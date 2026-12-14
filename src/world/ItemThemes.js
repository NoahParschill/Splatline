// Presentation only. Network IDs, effect times, pickup colours and scoring stay common.
const rows = {
  yard: ['rig','plane','swift',0xf09727,0x354357,'Lift rig|Site dome|Overdrive|Work vest|Toolbox|UAV|Drone|Rain|Counter'],
  drain: ['pump','ray','sub',0x36c8bd,0x32484d,'Pump pack|Bubble|Surge|Pipe guard|Dry box|Manta|Mini sub|Flood|Buoy'],
  playroom: ['balloons','blimp','bee',0xff5467,0x3977d4,'Balloon bunch|Soap bubble|Sugar rush|Toy shield|Lunch box|Blimp|Wind-up bee|Confetti|Star'],
  frost: ['skis','owl','snow',0xc7efff,0x276a91,'Sky skis|Ice dome|Snow rush|Ice plate|Rescue kit|Snow owl|Snowball|Flurry|Icicle'],
  market: ['lantern','kite','lantern',0xff4930,0x60264a,'Sky lantern|Silk dome|Tea rush|Jade guard|Bento box|Kite|Lantern|Petals|Comet'],
  stadium: ['broom','owl','orb',0xe8b84c,0x623785,'Broom|Ward|Haste|Spell shield|Spell chest|Owl|Goldwing|Stardust|Charm'],
  forest: ['firefly','owl','firefly',0xc5f077,0x276048,'Firefly wings|Dew dome|Wild honey|Bark guard|Camp kit|Night owl|Firefly|Pollen|Acorn'],
  hangar: ['pods','shuttle','bot',0xff9543,0x576a8a,'Dock thrusters|Force field|Overclock|Alloy plate|Cargo pod|Shuttle|Droid|Ion rain|Pulse'],
  starship: ['eva','satellite','probe',0x86e7ff,0x213566,'EVA booster|Deflector|Warp rush|Hull plate|EVA case|Satellite|Probe|Meteors|Pulsar'],
  shrine: ['fan','crane','koi',0xe74a2e,0x4e2326,'Maple fans|Spirit ward|Quick tea|Crest|Tea box|Crane|Koi|Maples|Seal'],
  cove: ['sail','gull','parrot',0xffd668,0x804329,'Sail rig|Sea mist|Trade wind|Buckler|Treasure|Gull|Parrot|Pearls|Flare'],
  museum: ['scarab','scarab','relic',0x4fd1c2,0xa36b28,'Scarab wings|Sun disk|Elixir|Aegis|Relic case|Scarab|Sun orb|Amber|Ankh'],
  sweden: ['mill','gull','horse',0xffcf38,0x2858a1,'Mill wings|Dew shield|Berry rush|Oak guard|Picnic box|Gull|Dala horse|Berries|Rune'],
  voxel: ['blocks','bee','cube',0x7ad379,0x725441,'Block wings|Pixel dome|Boost cube|Block plate|Chest|Bee|Cube|Pixels|Shard'],
  manor: ['bat','raven','bat',0xc7976d,0x432548,'Bat wings|Ghost veil|Elixir|Knight crest|Trunk|Raven|Bat|Embers|Wisp'],
  alien: ['crystals','ray','jelly',0x96fff4,0x7837bc,'Crystal fins|Spore dome|Nectar|Chitin|Seed pod|Sky ray|Medusa|Spores|Bloom'],
};
export const THEMES=Object.fromEntries(Object.entries(rows).map(([id,[flight,scan,drone,accent,base,names]])=>{
  const [jetpack,shield,rapid,armor,supply,...rewards]=names.toUpperCase().split('|');
  return [id,{id,flight,scan,drone,accent,base,jetpack,broom:jetpack,shield,rapid,armor,supply,rewards}];
}));
export const themeFor=id=>THEMES[id] || THEMES.yard;
