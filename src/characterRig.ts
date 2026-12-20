import {
  AbstractMesh, Axis, Bone, Color3, PBRMaterial, Quaternion, Scene,
  SceneLoader, ShadowGenerator, Skeleton, Space, TransformNode, Vector3
} from "@babylonjs/core";
import "@babylonjs/loaders/glTF";

export type CharacterMotion = "idle" | "walk" | "run" | "talk" | "wave";

interface RigInstance {
  skeleton: Skeleton;
  skinnedMesh: AbstractMesh;
  bones: Map<string, Bone>;
  rest: Map<string, Quaternion>;
  height: number;
}

export class RiggedCharacterSystem {
  private scene: Scene;
  private shadows: ShadowGenerator;
  private modelUrlPromise?: Promise<string>;
  private rigs = new Map<string, RigInstance>();
  private sourceUrl = "assets/characters/quaternius-superhero-male.glb.base64";

  constructor(scene: Scene, shadows: ShadowGenerator) {
    this.scene = scene;
    this.shadows = shadows;
  }

  private async getModelUrl(): Promise<string> {
    if (!this.modelUrlPromise) {
      this.modelUrlPromise = (async () => {
        const response = await fetch(import.meta.env.BASE_URL + this.sourceUrl);
        if (!response.ok) throw new Error("Rigged character asset could not be fetched: " + response.status);
        const base64 = (await response.text()).replace(/\s+/g, "");
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const blob = new Blob([bytes], { type: "model/gltf-binary" });
        return URL.createObjectURL(blob);
      })();
    }
    return this.modelUrlPromise;
  }

  async attach(
    id: string,
    wrapper: TransformNode,
    targetHeight = 1.78,
    tint = new Color3(0.82, 0.86, 0.88),
    bodyWidth = 1
  ): Promise<void> {
    try {
      const url = await this.getModelUrl();
      const imported = await SceneLoader.ImportMeshAsync("", "", url, this.scene, undefined, ".glb");
      const skeleton = imported.skeletons[0];
      if (!skeleton) throw new Error("The Quaternius character has no humanoid skeleton.");

      const skinnedMesh = imported.meshes.find(mesh => mesh.skeleton === skeleton);
      const modelRoot = imported.meshes.find(mesh => mesh.parent === null) ?? imported.meshes[0];
      if (!skinnedMesh || !modelRoot) throw new Error("The imported character mesh was not found.");

      wrapper.getChildMeshes().filter(mesh => mesh.name !== "player-camera-anchor").forEach(mesh => mesh.dispose(false, false));
      modelRoot.parent = wrapper;
      modelRoot.position.set(0, 0, 0);
      modelRoot.rotation.set(0, Math.PI, 0);
      modelRoot.scaling.setAll(1);
      modelRoot.computeWorldMatrix(true);
      const bounds = skinnedMesh.getBoundingInfo().boundingBox;
      const sourceHeight = Math.max(0.01, bounds.maximumWorld.y - bounds.minimumWorld.y);
      const scale = targetHeight / sourceHeight;
      modelRoot.scaling.set(scale * bodyWidth, scale, scale * bodyWidth);
      modelRoot.computeWorldMatrix(true);
      const minY = skinnedMesh.getBoundingInfo().boundingBox.minimumWorld.y;
      modelRoot.position.y -= minY - wrapper.getAbsolutePosition().y;
      modelRoot.computeWorldMatrix(true);

      for (const mesh of imported.meshes) {
        mesh.receiveShadows = true;
        this.shadows.addShadowCaster(mesh);
        if (mesh.material instanceof PBRMaterial) {
          const base = mesh.material.albedoColor;
          mesh.material.albedoColor = Color3.Lerp(base, tint, 0.13);
          mesh.material.environmentIntensity = Math.max(mesh.material.environmentIntensity, 0.6);
        }
      }

      const bones = new Map<string, Bone>();
      const rest = new Map<string, Quaternion>();
      for (const bone of skeleton.bones) {
        bones.set(bone.name.toLowerCase(), bone);
        rest.set(bone.name.toLowerCase(), bone.getRotationQuaternion(Space.LOCAL).clone());
      }
      this.rigs.set(id, { skeleton, skinnedMesh, bones, rest, height: targetHeight });
    } catch (error) {
      console.warn("Rigged humanoid could not be attached; geometric fallback remains active.", id, error);
    }
  }

  private setRotation(rig: RigInstance, name: string, angle: number, axis = Axis.X): void {
    const key = name.toLowerCase();
    const bone = rig.bones.get(key);
    const rest = rig.rest.get(key);
    if (!bone || !rest) return;
    bone.setRotationQuaternion(rest.multiply(Quaternion.RotationAxis(axis, angle)), Space.LOCAL);
  }

  update(id: string, motion: CharacterMotion, time: number, weight = 1): void {
    const rig = this.rigs.get(id);
    if (!rig) return;
    const pulse = Math.sin(time * 1.9 + id.length) * 0.025;
    const moving = motion === "walk" || motion === "run";
    const speed = motion === "run" ? 13.2 : 8.6;
    const amplitude = motion === "run" ? 0.72 : 0.42;
    const swing = moving ? Math.sin(time * speed) * amplitude * weight : 0;
    const armSwing = moving ? -Math.sin(time * speed) * (motion === "run" ? 0.52 : 0.29) * weight : 0;
    const talking = motion === "talk" || motion === "wave";

    this.setRotation(rig, "thigh_l", swing);
    this.setRotation(rig, "thigh_r", -swing);
    this.setRotation(rig, "calf_l", Math.max(0, -swing) * 0.55);
    this.setRotation(rig, "calf_r", Math.max(0, swing) * 0.55);
    this.setRotation(rig, "upperarm_l", armSwing + (talking ? -0.1 : 0.02 * Math.sin(time * 1.1)));
    this.setRotation(rig, "upperarm_r", -armSwing + (talking ? -0.34 - Math.sin(time * 2.8) * 0.12 : 0.02 * Math.sin(time * 1.2)));
    this.setRotation(rig, "lowerarm_l", talking ? -0.22 : 0.08);
    this.setRotation(rig, "lowerarm_r", motion === "wave" ? -0.9 + Math.sin(time * 7) * 0.35 : (talking ? -0.55 : -0.04));
    this.setRotation(rig, "spine_02", moving ? Math.sin(time * speed * 2) * 0.035 : pulse);
    this.setRotation(rig, "neck_01", Math.sin(time * 0.75) * 0.035 + (talking ? 0.07 : 0));
    this.setRotation(rig, "head", Math.sin(time * 1.25) * 0.035 + (talking ? -0.05 : 0));
  }

  has(id: string): boolean {
    return this.rigs.has(id);
  }

  getBoneCount(id: string): number {
    return this.rigs.get(id)?.bones.size ?? 0;
  }

  dispose(): void {
    if (this.modelUrlPromise) {
      void this.modelUrlPromise.then(url => URL.revokeObjectURL(url)).catch(() => undefined);
    }
    this.rigs.clear();
  }
}
