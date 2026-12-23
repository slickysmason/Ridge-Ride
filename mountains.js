'use strict';

function createSummitMaterial(T,renderer) {
  const size=512;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  const pixels=ctx.createImageData(size,size);
  function hash(x,y,seed){
    let bits=Math.imul(x+17,374761393)^Math.imul(y+53,668265263)^seed;
    bits=Math.imul(bits^(bits>>>13),1274126177);
    return ((bits^(bits>>>16))>>>0)/4294967295;
  }
  function noise(x,y,period,seed) {
    const a=Math.floor(x*period),b=Math.floor(y*period);
    let u=x*period-a,v=y*period-b;
    u=u*u*(3-2*u); v=v*v*(3-2*v);
    const i=(a%period+period)%period,j=(b%period+period)%period;
    const p=(i+1)%period,q=(j+1)%period;
    const north=hash(i,j,seed)*(1-u)+hash(p,j,seed)*u;
    const south=hash(i,q,seed)*(1-u)+hash(p,q,seed)*u;
    return north*(1-v)+south*v;
  }
  for(let y=0;y<size;y++) {
    for(let x=0;x<size;x++) {
      const u=x/size,v=y/size;
      const base=noise(u,v,7,21);
      const basin=noise(u,v,17,431);
      const warp=(base-.5)*.13;
      const fragments=noise(u+warp,v-warp,47,758);
      const grain=noise(u,v,167,39);
      const crack=Math.abs(Math.sin(6.2831853*(v*8+u*3)+(base-.5)*2.5+fragments*.30));
      const mineral=Math.max(0,noise(u+warp*.3,v,29,719)-.46)*1.85;
      const surface=Math.min(1,.25+base*.26+basin*.14+fragments*.21+grain*.12+Math.min(.11,crack*.21));
      const relief=.13+basin*.20+fragments*.36+grain*.14+Math.min(.17,crack*.51);
      pixels.data.set([surface*255,relief*255,mineral*255,255],(y*size+x)*4);
    }
  }
  ctx.putImageData(pixels,0,0);
  const geology=new T.CanvasTexture(canvas);
  geology.colorSpace=T.NoColorSpace;
  geology.wrapS=geology.wrapT=T.RepeatWrapping;
  geology.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);
  const reliefStrength={value:.48};
  // Themed rides raise this to blanket the ground in snow; 0 keeps the normal meadow.
  const snowCoverage={value:0};
  globalThis.ridgeSetSnow=amount=>{snowCoverage.value=Math.max(0,Math.min(1,Number(amount)||0));return snowCoverage.value;};
  globalThis.ridgeSnowValue=()=>snowCoverage.value;

  function material(map = null) {
    const near=Boolean(map);
    const surface=new T.MeshStandardMaterial({vertexColors:true,roughness:.94,map});
    surface.customProgramCacheKey=()=>near?'alpine-rock-hillside':'alpine-rock-summit';
    surface.onBeforeCompile=shader=>{
      shader.uniforms.stoneAtlas={value:geology};
      shader.uniforms.stoneRelief=reliefStrength;
      shader.uniforms.snowCoverage=snowCoverage;
      shader.vertexShader='varying vec3 vStonePoint;\nvarying vec3 vStoneNormal;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvStonePoint = position;\nvStoneNormal = normal;'
      );
      shader.fragmentShader=`
        varying vec3 vStonePoint;
        varying vec3 vStoneNormal;
        uniform sampler2D stoneAtlas;
        uniform float stoneRelief;
        uniform float snowCoverage;
      `+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 stoneNormal = normalize(vStoneNormal);
        vec3 ax = pow(abs(stoneNormal),vec3(4.0));
        ax /= max(.0001,ax.x+ax.y+ax.z);
        vec3 wp = vStonePoint * ${near ? '.047' : '.017'};
        vec3 geology = texture2D(stoneAtlas,wp.yz).rgb*ax.x
          + texture2D(stoneAtlas,wp.xz).rgb*ax.y
          + texture2D(stoneAtlas,wp.xy).rgb*ax.z;
        float cliff = 1.0 - smoothstep(.38,.89,abs(stoneNormal.y));
        float snow = smoothstep(380.,660.,vStonePoint.y+70.*(geology.g-.5))
          * smoothstep(.23,.76,abs(stoneNormal.y)+.14*(geology.b-.5));
        float rockInfluence = ${near ? 'cliff * .64' : 'mix(.83,.32,snow)'};
        vec3 terrainWarp = vStonePoint * ${near ? '.012' : '.0039'};
        vec3 strataMap = texture2D(stoneAtlas,terrainWarp.yz).rgb*ax.x
          + texture2D(stoneAtlas,terrainWarp.xz).rgb*ax.y
          + texture2D(stoneAtlas,terrainWarp.xy).rgb*ax.z;
        float fold = sin(vStonePoint.x*.007 - vStonePoint.z*.003) * ${near ? '3.3' : '23.'};
        fold += (strataMap.g-.5) * ${near ? '6.2' : '64.'};
        float layer = (vStonePoint.y + vStonePoint.x*.18 - vStonePoint.z*.14 + fold) * ${near ? '.27' : '.051'};
        float split = abs(fract(layer + (geology.b-.43)*.25)-.5);
        float exposed = smoothstep(.4,.69,strataMap.r) * mix(1.,.28,snow);
        float bedding = mix(1.0,mix(.78,1.11,smoothstep(.035,.20,split)),exposed);
        float stoneTone = mix(.63,1.30,clamp((geology.r-.31)*2.15,0.,1.));
        vec3 warmth = mix(vec3(.86,.92,1.05),vec3(1.12,1.015,.91),geology.b);
        diffuseColor.rgb *= mix(vec3(1.0),warmth * stoneTone * mix(1.0,bedding,cliff),rockInfluence);
        // Gentle ground carries no rock detail, so add grass-scale grain where it is close to the
        // camera, fading out with distance so the far hills do not shimmer.
        float flatGround = smoothstep(.82, .98, abs(stoneNormal.y));
        float camDist = distance(cameraPosition, vStonePoint);
        float nearFade = 1.0 - smoothstep(35., 210., camDist);
        float grain = texture2D(stoneAtlas, vStonePoint.xz * 1.15).g;
        float clump = texture2D(stoneAtlas, vStonePoint.zx * .34).r;
        diffuseColor.rgb *= mix(1.0, (.76 + .38 * grain) * (.88 + .24 * clump), flatGround * nearFade * .95);
        // Snow settles on flat ground first and thins on steep rock, like real cover.
        if (snowCoverage > 0.001) {
          float snowFlat = smoothstep(.52, .96, abs(stoneNormal.y));
          float drift = .88 + .12 * grain;
          vec3 snowTone = vec3(.92, .95, .99) * drift;
          diffuseColor.rgb = mix(diffuseColor.rgb, snowTone, snowCoverage * (.34 + .63 * snowFlat));
        }
        float strataRelief = ((geology.g-.5)*.72+(bedding-.99)*.32) * rockInfluence * stoneRelief;
      `).replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 stoneDx = dFdx(-vViewPosition);
        vec3 stoneDy = dFdy(-vViewPosition);
        vec3 stoneR1 = cross(stoneDy,normal);
        vec3 stoneR2 = cross(normal,stoneDx);
        float stoneDet = dot(stoneDx,stoneR1) * faceDirection;
        vec3 stoneGradient = sign(stoneDet) * (dFdx(strataRelief)*stoneR1+dFdy(strataRelief)*stoneR2);
        normal = normalize(max(abs(stoneDet),.00001)*normal - stoneGradient);
      `);
    };
    return surface;
  }
  return {material,setQuality:level=>{reliefStrength.value={high:.48,medium:.33,low:.16}[level];}};
}

