// Keys are MIDI roots. Patterns are chord degrees on each eighth, with
// rests marked by null. Six pulses give the acoustic maps a lilting 6/8.
const major=[0,2,4,5,7,9,11], dorian=[0,2,3,5,7,9,10], minor=[0,2,3,5,7,8,10];
const lydian=[0,2,4,6,7,9,11], mixolydian=[0,2,4,5,7,9,10], phrygian=[0,1,3,5,7,8,10];
const theme=(key,bpm,scale,lead,pattern,groove,chords,brightness=3350)=>
  ({key,bpm,scale,lead,pattern,groove,chords,brightness,meter:pattern.length});

export const THEMES={
  menu:theme(50,99,major,'keys',[0,4,7,2,4,7,8,4],'pop',[0,4,5,3],4150),
  yard:theme(48,91,dorian,'reed',[0,null,4,7,0,2,null,4],'break',[0,3,6,2]),
  playroom:theme(53,92,major,'toy',[0,4,2,7,4,2],'waltz',[0,3,4,0],4400),
  frost:theme(51,78,lydian,'glass',[7,null,4,2,0,4,8,null],'drift',[0,1,5,4],3950),
  market:theme(49,102,minor,'neon',[0,7,null,4,6,null,2,7],'break',[0,5,3,4],4300),
  stadium:theme(55,106,mixolydian,'brass',[0,null,0,4,7,null,4,2],'pop',[0,6,3,0],4100),
  forest:theme(48,75,dorian,'flute',[0,4,null,2,7,4],'folk',[0,2,6,3],2600),
  drain:theme(44,88,phrygian,'metal',[0,null,4,null,0,1,4,null],'machine',[0,1,0,6],2750),
  hangar:theme(47,104,minor,'reed',[0,4,7,4,2,0,6,4],'machine',[0,2,5,3],3200),
  starship:theme(40,114,dorian,'neon',[0,7,4,9,7,11,4,7],'orbit',[0,6,3,0],5500),
  shrine:theme(50,71,mixolydian,'flute',[7,4,0,null,4,7,null,8],'drift',[0,3,0,6],3200),
  cove:theme(50,86,dorian,'fiddle',[0,2,4,7,4,2],'folk',[0,6,3,4]),
  museum:theme(48,76,minor,'keys',[0,4,7,9,7,4],'waltz',[0,3,5,4],2600),
  sweden:theme(55,84,major,'fiddle',[0,4,7,2,4,8],'folk',[0,4,5,3],3850),
  voxel:theme(52,97,mixolydian,'chip',[0,7,4,2,4,7,6,2],'pop',[0,3,6,4],2700),
  manor:theme(45,67,[0,1,3,5,7,8,11],'chime',[0,null,4,7,null,1,4,null],'haunt',[0,1,0,4],2900),
  alien:theme(46,83,lydian,'glass',[0,7,4,null,8,2,7,4],'orbit',[0,1,4,1],3900)
};

export function midi(theme,degree){
  return theme.key+theme.scale[(degree%7+7)%7]+12*Math.floor(degree/7);
}
