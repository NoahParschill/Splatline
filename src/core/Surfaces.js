// Material names from the map builders. Only thin floor finishes are sampled
// separately from collision geometry (e.g. carpet over marble).
const floors = {
  alien:'stone', cove:'sand', drain:'stone', forest:'grass', frost:'snow', hangar:'stone',
  manor:'grass', market:'stone', museum:'stone', playroom:'wood', shrine:'grass',
  stadium:'grass', starship:'metal', sweden:'grass', voxel:'grass', yard:'stone'
};
const names = new Map();
export function materialOf(key){
  if(!key)return null;
  if(names.has(key))return names.get(key);
  const type=/carpet|rug|felt|cloth|fabric|velvet|matting/i.test(key)?'cloth':
    /parquet|timber|plank|wood|bark|birch|siding|books|bamboo|crate|pallet|logwall/i.test(key)?'wood':
    /glass|crystal|window|icefield/i.test(key)?'glass':
    /metal|grate|steel|iron|brass|gold|copper|rail|alloy|tinroof|alumin/i.test(key)?'metal':
    /grass|leaf|hedge|leaves|hay|needles|moss|turf/i.test(key)?'grass':
    /snow|powder/i.test(key)?'snow':
    /sand(?!stone)|beach/i.test(key)?'sand':
    /gravel|dirt|soil|earth|pebble|mulch/i.test(key)?'gravel':
    /water|puddle/i.test(key)?'water':
    /rock|stone|marble|slate|brick|concrete|plaster|granite|pav|tile|asphalt|cement|cobble/i.test(key)?'stone':null;
  names.set(key,type);
  return type;
}

export function contactSurface(sim,pos,box=null,up=true){
  if(up){
    if(pos.y<.3 && pos.y>=-.1 && (sim.arena.waterAt?.(pos.x,pos.z)>.03 || sim.occ.wetFloor?.(pos.x,pos.z)))return 'water';
    const layers=sim.occ.floorFinishes;
    if(layers){
      for(let i=layers.length-1;i>=0;i--){
        const {a,b,type}=layers[i];
        if(Math.abs(pos.y-b[1])<.17&&pos.x>=a[0]&&pos.x<=b[0]&&pos.z>=a[2]&&pos.z<=b[2])return type;
      }
    }
  }
  if(box?.walkableDeck)return 'wood';
  if(box?.door || box?.kind==='switch'||(sim.map==='yard'&&box?.kind==='can'))return 'metal';
  const type=materialOf(box?.finish)||materialOf(box?.kind);
  if(type)return type;
  if(box&&(!up||Math.abs(pos.y)>.15))return sim.map==='starship'?'metal':'stone';
  return floors[sim.map]||'stone';
}

export function footSurface(sim,pos){
  const above=pos.clone(), below=pos.clone();
  above.y+=.16;below.y-=.42;
  const hit=sim.occ.raycast(above,below);
  return contactSurface(sim,hit?.point||pos,hit?.box);
}
