import {
  Color3, DirectionalLight, DynamicTexture, Matrix, Mesh, MeshBuilder, PBRMaterial,
  Quaternion, Scene, ShadowGenerator, StandardMaterial, TransformNode, Vector2, Vector3
} from "@babylonjs/core";
import { WaterMaterial } from "@babylonjs/materials/water/waterMaterial";

export type CityObstacle = { x:number; z:number; w:number; d:number };
type MovingVehicle = { root:TransformNode; speed:number; axis:"x"|"z"; low:number; high:number; fixed:number };
type WindTree = { root:TransformNode; phase:number; strength:number };

function nextCityBuildFrame():Promise<void>{
  return new Promise(resolve=>requestAnimationFrame(()=>resolve()));
}

export class MegaCityBuilder {
  private scene:Scene;
  private shadows:ShadowGenerator;
  private roadMaterial:PBRMaterial;
  private buildingMaterials:PBRMaterial[]=[];
  private windowMaterial:PBRMaterial;
  private lampMaterial:PBRMaterial;
  private trees:WindTree[]=[];
  private vehicles:MovingVehicle[]=[];
  private cityMeshes:Mesh[]=[];
  readonly obstacles:CityObstacle[]=[];
  readonly cityName="ملا کلا";

  constructor(scene:Scene,shadows:ShadowGenerator,roadMaterial:PBRMaterial){
    this.scene=scene;
    this.shadows=shadows;
    this.roadMaterial=roadMaterial;
    this.windowMaterial=this.pbr("downtown-window-glass",new Color3(0.055,0.16,0.22),0.17,0.34);
    this.windowMaterial.emissiveColor=new Color3(0.025,0.045,0.055);
    this.lampMaterial=this.pbr("city-lamp-metal",new Color3(0.075,0.095,0.105),0.34,0.78);
    const colors=[
      new Color3(0.47,0.43,0.36),new Color3(0.57,0.49,0.39),
      new Color3(0.34,0.39,0.43),new Color3(0.56,0.55,0.49),
      new Color3(0.35,0.30,0.28),new Color3(0.65,0.59,0.49),
      new Color3(0.41,0.47,0.44),new Color3(0.50,0.51,0.52)
    ];
    this.buildingMaterials=colors.map((color,i)=>this.pbr("city-facade-"+i,color,0.82));
  }

  private pbr(name:string,color:Color3,roughness=0.8,metallic=0):PBRMaterial{
    const material=new PBRMaterial(name,this.scene);
    material.albedoColor=color;
    material.roughness=roughness;
    material.metallic=metallic;
    material.environmentIntensity=0.55;
    return material;
  }

  private box(name:string,pos:Vector3,size:Vector3,mat:PBRMaterial|StandardMaterial,shadows=true):Mesh{
    const mesh=MeshBuilder.CreateBox(name,{width:size.x,height:size.y,depth:size.z},this.scene);
    mesh.position.copyFrom(pos);
    mesh.material=mat;
    mesh.receiveShadows=true;
    if(shadows)this.shadows.addShadowCaster(mesh);
    this.cityMeshes.push(mesh);
    return mesh;
  }

  private sign(text:string,pos:Vector3,width:number,height:number,color:string):void{
    const tex=new DynamicTexture("city-sign-"+text,{width:1024,height:256},this.scene,true);
    const ctx=tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.fillStyle=color;ctx.fillRect(0,0,1024,256);
    ctx.strokeStyle="#b3e8e4";ctx.lineWidth=9;ctx.strokeRect(10,10,1004,236);
    ctx.fillStyle="#f2f7f4";ctx.font="bold 100px Tahoma";ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.fillText(text,512,132);tex.update();
    const m=new StandardMaterial("city-sign-material-"+text,this.scene);
    m.diffuseTexture=tex;m.emissiveColor=new Color3(0.15,0.2,0.22);
    const plane=MeshBuilder.CreatePlane("city-sign-"+text,{width,height},this.scene);
    plane.position.copyFrom(pos);plane.material=m;
    this.cityMeshes.push(plane);
  }

  async build(water?:WaterMaterial):Promise<void>{
    const centerX=510,centerZ=-14;
    const block=64,street=15,pitch=block+street;
    const columns=9,rows=8;
    const left=centerX-(columns*pitch)/2;
    const top=centerZ-(rows*pitch)/2;
    const roadMat=this.roadMaterial;
    const sidewalk=this.pbr("city-sidewalk-pbr",new Color3(0.39,0.42,0.41),0.91);
    const marking=this.pbr("city-road-markings",new Color3(0.78,0.76,0.65),0.8);
    const curb=this.pbr("city-curb",new Color3(0.54,0.56,0.52),0.86);
    const roofing=this.pbr("city-rooftop",new Color3(0.17,0.2,0.22),0.76);
    const metal=this.pbr("city-balcony-metal",new Color3(0.12,0.17,0.18),0.42,0.64);
    const shopGlass=this.pbr("city-storefront-glass",new Color3(0.07,0.2,0.25),0.12,0.3);
    const parkGrass=this.pbr("city-park-grass",new Color3(0.12,0.24,0.15),0.98);
    const parkPath=this.pbr("city-park-path",new Color3(0.48,0.43,0.34),0.92);

    // A broad urban road lattice: 9 north-south avenues and 8 east-west streets.
    for(let i=0;i<=columns;i++){
      const x=left+i*pitch;
      const road=MeshBuilder.CreateGround("avenue-north-south-"+i,{width:street,height:rows*pitch+street,subdivisions:2},this.scene);
      road.position.set(x,0.028,centerZ);road.material=roadMat;road.receiveShadows=true;
      const verge=MeshBuilder.CreateGround("avenue-verge-"+i,{width:2.2,height:rows*pitch+street},this.scene);
      verge.position.set(x+street/2+1.1,0.042,centerZ);verge.material=sidewalk;
      const verge2=verge.clone("avenue-verge-opposite-"+i);verge2.position.x=x-street/2-1.1;
      for(let z=top;z<top+rows*pitch;z+=86){
        this.box("lane-dash-ns",new Vector3(x,0.055,z),new Vector3(0.17,0.018,5.6),marking,false);
      }
      await nextCityBuildFrame();
    }
    for(let j=0;j<=rows;j++){
      const z=top+j*pitch;
      const road=MeshBuilder.CreateGround("boulevard-east-west-"+j,{width:columns*pitch+street,height:street,subdivisions:2},this.scene);
      road.position.set(centerX,0.03,z);road.material=roadMat;road.receiveShadows=true;
      const verge=MeshBuilder.CreateGround("boulevard-verge-"+j,{width:columns*pitch+street,height:2.2},this.scene);
      verge.position.set(centerX,0.044,z+street/2+1.1);verge.material=sidewalk;
      const verge2=verge.clone("boulevard-verge-opposite-"+j);verge2.position.z=z-street/2-1.1;
      for(let x=left;x<left+columns*pitch;x+=86){
        this.box("lane-dash-ew",new Vector3(x,0.056,z),new Vector3(5.6,0.018,0.17),marking,false);
      }
      await nextCityBuildFrame();
    }
    await nextCityBuildFrame();

    // One thin-instance window mesh renders thousands of windows in a small number of draw calls.
    const windows=MeshBuilder.CreateBox("city-windows-thin-instance-source",{size:1},this.scene);
    windows.material=this.windowMaterial;
    windows.isPickable=false;
    windows.thinInstanceAdd(Matrix.Translation(0,-10000,0));
    const addWindow=(x:number,y:number,z:number,scale:Vector3,yaw=0)=>{
      const rotation=Quaternion.RotationAxis(Vector3.Up(),yaw);
      const matrix=Matrix.Compose(scale,rotation,new Vector3(x,y,z));
      windows.thinInstanceAdd(matrix);
    };

    let buildingId=0;
    for(let gx=0;gx<columns;gx++){
      for(let gz=0;gz<rows;gz++){
        const blockX=left+street+gx*pitch+block/2;
        const blockZ=top+street+gz*pitch+block/2;
        // A pocket park breaks the grid and gives the district a recognizable centre.
        const parkCell=(gx===4&&gz===3)||(gx===2&&gz===6);
        if(parkCell){
          const park=MeshBuilder.CreateGround("city-neighbourhood-park-"+gx+"-"+gz,{width:block-4,height:block-4},this.scene);
          park.position.set(blockX,0.048,blockZ);park.material=parkGrass;park.receiveShadows=true;
          for(let n=0;n<6;n++){
            this.tree(blockX-22+(n%3)*20,blockZ-17+Math.floor(n/3)*31,0.7+(n%2)*0.12);
          }
          const path=MeshBuilder.CreateGround("park-cross-path-"+gx+"-"+gz,{width:block-13,height:2.6},this.scene);
          path.position.set(blockX,0.07,blockZ);path.material=parkPath;
          await nextCityBuildFrame();
          continue;
        }

        const industrial=gx>=7;
        const residential=gz>=5&&gx<=3;
        const count=industrial?1:((gx+gz)%3===0?3:2);
        for(let n=0;n<count;n++){
          const bw=industrial?28:(count===3?17:24);
          const bd=industrial?38:(count===3?18:24);
          const h=industrial?8+((gx*11+gz*7)%4)*1.6:residential?8+((gx*3+gz*5+n*2)%4)*2.1:12+((gx*7+gz*9+n*5)%9)*4.0;
          const offsetX=count===1?0:(n===0?-17:n===1?17:0);
          const offsetZ=count===3&&n===2?18:((n%2===0)?-7:8);
          const x=blockX+offsetX,z=blockZ+offsetZ;
          const mat=industrial?this.buildingMaterials[4]:this.buildingMaterials[(gx*3+gz*5+n)%this.buildingMaterials.length];
          const building=this.box("city-building-"+buildingId,new Vector3(x,h/2,z),new Vector3(bw,h,bd),mat);
          this.obstacles.push({x,z,w:bw,d:bd});
          this.box("city-building-roof-"+buildingId,new Vector3(x,h+0.12,z),new Vector3(bw+0.5,0.24,bd+0.5),roofing,false);
          this.box("building-entry-"+buildingId,new Vector3(x,1.15,z+bd/2+0.05),new Vector3(2.2,2.25,0.13),shopGlass,false);

          for(let floor=1;floor<h-1.7;floor+=2.9){
            for(let col=-1;col<=1;col++){
              const wx=x+col*(bw/3.5);
              addWindow(wx,floor+0.95,z+bd/2+0.08,new Vector3(1.7,1.45,0.12));
              addWindow(wx,floor+0.95,z-bd/2-0.08,new Vector3(1.7,1.45,0.12),Math.PI);
              if(bd>19){
                addWindow(x+bw/2+0.08,floor+0.95,z+col*(bd/3.6),new Vector3(1.7,1.45,0.12),Math.PI/2);
                addWindow(x-bw/2-0.08,floor+0.95,z+col*(bd/3.6),new Vector3(1.7,1.45,0.12),-Math.PI/2);
              }
            }
            await nextCityBuildFrame();
          }
          if(!industrial&&h>17&&buildingId%2===0){
            for(const side of [-1,1]){
              const balcony=this.box("apartment-balcony-"+buildingId,new Vector3(x+side*(bw/2+0.6),5.2,z+bd/2+0.32),new Vector3(0.12,1.05,bd*0.68),metal,false);
              balcony.isPickable=false;
            }
          }
          if(buildingId%6===0){
            const color=buildingId%12===0?"#744a32":"#1c4d58";
            this.sign(industrial?"کارگاه صنعتی":residential?"فروشگاه محله":"مرکز خرید",new Vector3(x,h>9?3.5:2.5,z+bd/2+0.15),Math.min(11,bw*0.75),1.25,color);
          }
          if(buildingId%4===0){
            this.box("rooftop-vent-"+buildingId,new Vector3(x+bw*0.22,h+0.55,z-bd*0.18),new Vector3(1.8,0.9,1.4),metal,false);
          }
          buildingId++;
          await nextCityBuildFrame();
        }
      }
    }

    // Three recognizable districts and the main city square.
    this.sign("به شهر ملا کلا خوش آمدید",new Vector3(centerX,12,top-25),25,3,"#163f4a");
    this.sign("مرکز شهر",new Vector3(512,8,-20),13,1.8,"#214c5b");
    this.sign("محلهٔ مسکونی",new Vector3(260,5,170),12,1.5,"#385d4a");
    this.sign("ناحیهٔ صنعتی",new Vector3(815,5,-12),12,1.5,"#5b4735");

    // A wide waterfront river on the north edge of the city.
    const riverbank=this.pbr("riverbank-stone",new Color3(0.32,0.37,0.34),0.92);
    const riverSide=MeshBuilder.CreateGround("city-riverbank",{width:850,height:58},this.scene);
    riverSide.position.set(centerX,0.055,top-65);riverSide.material=riverbank;riverSide.receiveShadows=true;
    const promenade=MeshBuilder.CreateGround("riverside-promenade",{width:820,height:7},this.scene);
    promenade.position.set(centerX,0.075,top-92);promenade.material=sidewalk;
    const river=MeshBuilder.CreateGround("city-grand-river",{width:820,height:42,subdivisions:120},this.scene);
    river.position.set(centerX,0.12,top-60);
    if(water){
      river.material=water;
      water.addToRenderList(riverSide);
      water.addToRenderList(promenade);
      for(const mesh of this.cityMeshes){
        const p=mesh.getAbsolutePosition();
        if(Math.abs(p.x-centerX)<500&&Math.abs(p.z-(top-60))<100) water.addToRenderList(mesh);
      }
    }else river.material=this.pbr("river-water-fallback",new Color3(0.04,0.22,0.28),0.18,0.2);

    // Four bridge spans cross the river and connect the riverside districts.
    const bridgeMat=this.pbr("bridge-concrete",new Color3(0.39,0.42,0.43),0.72);
    const railMat=this.pbr("bridge-rail",new Color3(0.12,0.17,0.2),0.35,0.7);
    for(const x of [300,480,660,840]){
      this.box("river-bridge-deck",new Vector3(x,1.4,top-60),new Vector3(22,0.65,55),bridgeMat);
      for(const side of [-1,1]){
        this.box("bridge-guardrail",new Vector3(x+side*10.4,2.55,top-60),new Vector3(0.35,2.1,55),railMat);
      }
    }

    // Street lights, signs, benches and trees give the city street scale.
    await nextCityBuildFrame();
    for(let gx=0;gx<=columns;gx+=2){
      const x=left+gx*pitch;
      for(let gz=0;gz<=rows;gz+=2){
        const z=top+gz*pitch;
        this.streetLight(x+street/2+2,z+street/2+2);
        this.streetLight(x-street/2-2,z-street/2-2);
      }
      await nextCityBuildFrame();
    }
    for(let i=0;i<34;i++){
      const x=left+28+(i%9)*pitch;
      const z=top+28+Math.floor(i/9)*pitch;
      if(i%4===0)this.tree(x,z,0.8);
      if(i%4===0) await nextCityBuildFrame();
    }
    await nextCityBuildFrame();
    await this.buildTrafficVehicles();
    await nextCityBuildFrame();
  }

  private tree(x:number,z:number,scale=1):void{
    const root=new TransformNode("city-tree-root",this.scene);
    root.position.set(x,0,z);
    const bark=this.pbr("city-tree-bark",new Color3(0.18,0.12,0.075),0.96);
    const foliage=this.pbr("city-tree-foliage",new Color3(0.09,0.25,0.15),0.94);
    const trunk=MeshBuilder.CreateCylinder("city-tree-trunk",{height:4*scale,diameterTop:0.36*scale,diameterBottom:0.62*scale,tessellation:8},this.scene);
    trunk.position.y=2*scale;trunk.material=bark;trunk.parent=root;
    const crown=MeshBuilder.CreateSphere("city-tree-crown",{diameter:3.7*scale,segments:8},this.scene);
    crown.position.y=4.4*scale;crown.scaling.y=1.28;crown.material=foliage;crown.parent=root;
    this.shadows.addShadowCaster(trunk);this.shadows.addShadowCaster(crown);
    this.trees.push({root,phase:Math.random()*Math.PI*2,strength:0.028+Math.random()*0.02});
  }

  private streetLight(x:number,z:number):void{
    const root=new TransformNode("city-lamp-root",this.scene);
    root.position.set(x,0,z);
    const pole=MeshBuilder.CreateCylinder("city-lamp-pole",{height:6.4,diameter:0.15},this.scene);
    pole.position.y=3.2;pole.material=this.lampMaterial;pole.parent=root;
    const arm=MeshBuilder.CreateBox("city-lamp-arm",{width:1.6,height:0.12,depth:0.12},this.scene);
    arm.position.set(0.65,6.1,0);arm.material=this.lampMaterial;arm.parent=root;
    const bulb=MeshBuilder.CreateSphere("city-lamp-bulb",{diameter:0.35},this.scene);
    bulb.position.set(1.25,6.0,0);
    const emissive=new StandardMaterial("city-lamp-emissive",this.scene);
    emissive.emissiveColor=new Color3(0.98,0.77,0.43);
    bulb.material=emissive;bulb.parent=root;
    this.shadows.addShadowCaster(pole);
    this.cityMeshes.push(pole);
  }

  private async buildTrafficVehicles():Promise<void>{
    const colors=[new Color3(0.65,0.13,0.09),new Color3(0.12,0.22,0.28),new Color3(0.68,0.68,0.63),new Color3(0.16,0.33,0.24),new Color3(0.12,0.12,0.13)];
    const wheelMat=this.pbr("vehicle-tyre",new Color3(0.025,0.032,0.038),0.95);
    const glass=this.pbr("vehicle-glass",new Color3(0.055,0.15,0.2),0.14,0.25);
    for(let i=0;i<17;i++){
      const root=new TransformNode("city-car-"+i,this.scene);
      const x=200+(i%6)*118;
      const z=topRoadZ(i);
      root.position.set(x,0.02,z);
      const body=this.pbr("car-paint-"+i,colors[i%colors.length],0.35,0.45);
      const hull=MeshBuilder.CreateBox("vehicle-body-"+i,{width:4.2,height:0.95,depth:2.1},this.scene);
      hull.position.y=0.85;hull.material=body;hull.parent=root;
      const cabin=MeshBuilder.CreateBox("vehicle-cabin-"+i,{width:2.25,height:0.9,depth:1.85},this.scene);
      cabin.position.set(-0.15,1.72,0);cabin.material=glass;cabin.parent=root;
      for(const wx of [-1.4,1.4])for(const wz of [-1,1]){
        const wheel=MeshBuilder.CreateCylinder("vehicle-wheel-"+i,{height:0.32,diameter:0.92,tessellation:12},this.scene);
        wheel.rotation.x=Math.PI/2;wheel.position.set(wx,0.48,wz*0.97);wheel.material=wheelMat;wheel.parent=root;
      }
      const head=this.pbr("vehicle-headlight-"+i,new Color3(0.95,0.86,0.67),0.25);
      head.emissiveColor=new Color3(0.9,0.74,0.45);
      for(const side of [-1,1]){
        const lamp=MeshBuilder.CreateBox("vehicle-front-lamp",{width:0.35,height:0.22,depth:0.08},this.scene);
        lamp.position.set(2.12,0.9,side*0.66);lamp.material=head;lamp.parent=root;
      }
      this.shadows.addShadowCaster(hull);this.shadows.addShadowCaster(cabin);
      if(i<7){
        this.vehicles.push({root,speed:5.5+(i%3)*1.6,axis:"x",low:175,high:870,fixed:z});
      }
      await nextCityBuildFrame();
    }
  }

  update(dt:number,time:number,windSpeed:number):void{
    for(const tree of this.trees){
      tree.root.rotation.z=Math.sin(time*0.9+tree.phase)*tree.strength*windSpeed;
      tree.root.rotation.x=Math.cos(time*0.7+tree.phase)*tree.strength*windSpeed*0.5;
    }
    for(const vehicle of this.vehicles){
      vehicle.root.position.x+=vehicle.speed*dt;
      if(vehicle.root.position.x>vehicle.high)vehicle.root.position.x=vehicle.low;
    }
  }

  private getDummyRoadZ(index:number):number{
    const centerZ=-14;
    const rows=8,block=64,street=15,pitch=block+street;
    const top=centerZ-(rows*pitch)/2;
    return top+street/2+(index%8)*pitch;
  }
}
function topRoadZ(index:number):number{
  const centerZ=-14,rows=8,pitch=79;
  const top=centerZ-(rows*pitch)/2;
  return top+7.5+(index%rows)*pitch;
}
