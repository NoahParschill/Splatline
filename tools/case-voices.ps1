# Build one local PCM speech sprite with Windows' installed English voice.
$ErrorActionPreference='Stop'
$voice=New-Object -ComObject SAPI.SpVoice
$english=$voice.GetVoices("Language=409")
if (!$english.Count) {throw 'Install an English US voice first'}
$voice.Voice=$english.Item(0)
$voice.Rate=1
$lines=(node --input-type=module -e "import {LINES} from './src/core/CaseLines.js'; console.log(JSON.stringify(Object.values(LINES).flat()))") | ConvertFrom-Json
$folder=Join-Path $env:TEMP ('splat-voices-'+[guid]::NewGuid())
New-Item -ItemType Directory -Path $folder |Out-Null
$i=0
foreach($line in $lines){
  $stream=New-Object -ComObject SAPI.SpFileStream
  $stream.Format.Type=18
  $stream.Open("$folder\$i.wav",3,$false)
  $voice.AudioOutputStream=$stream
  [void]$voice.Speak($line,0)
  $stream.Close()
  $i++
}
@'
const fs=require('fs');
const clips=[], offsets=[];
let bytes=0;
for(let i=0;i<Number(process.argv[3]);i++){
 const f=fs.readFileSync(process.argv[2]+'/'+i+'.wav');
 if(f.readUInt32LE(24)!==16000||f.readUInt16LE(22)!==1||f.readUInt16LE(34)!==16)throw Error('Unexpected voice format '+f.readUInt32LE(24));
 const at=f.indexOf('data')+4;
 const pcm=f.subarray(at+4,at+4+f.readUInt32LE(at));
 offsets.push([bytes/32000,pcm.length/32000]);clips.push(pcm);bytes+=pcm.length;
}
const h=Buffer.alloc(44);
h.write('RIFF');h.writeUInt32LE(bytes+36,4);h.write('WAVEfmt ',8);
h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);
h.writeUInt32LE(16000,24);h.writeUInt32LE(32000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);
h.write('data',36);h.writeUInt32LE(bytes,40);
fs.writeFileSync('assets/undercover/voices.wav',Buffer.concat([h,...clips]));
fs.writeFileSync('src/ui/CaseClips.js','export const CLIPS = '+JSON.stringify(offsets)+';\n');
console.log(offsets.length,'voices',bytes);
'@ | node - $folder $i
