"use strict";
// Numeric test vectors from the four sources in index.html. Each block
// retains both published CRCs; the checker must never regenerate them.
const manualSuite = (() => {
  const cases=[];
  function block(prefix,unitId,fc,start,count,request,reply,points) {
    for (const [address,name,type,scale,unit,expected] of points) {
      cases.push({id:prefix+"-"+address,name,unitId,fc,start,count,address,type,
        order:type==="float32"?"ABCD":"AB",scale,unit,expected,tolerance:0,request,reply});
    }
  }
  block("SEN0601",1,3,0,3,"01 03 00 00 00 03 05 CB","01 03 06 02 92 FF 9B 03 E8 D8 0F",[
    [1,"SEN0601 · Soil temperature","int16",0.1,"°C",-10.1],
    [0,"SEN0601 · Moisture","uint16",0.1,"%",65.8],
    [2,"SEN0601 · Conductivity","uint16",1,"µS/cm",1000]
  ]);
  block("SEN0662",87,4,6,6,"57 04 00 06 00 06 9C 3F","57 04 0C 40 E0 00 00 41 80 00 00 41 B8 00 00 C5 58",[
    [6,"SEN0662 · PM1.0","float32",1,"µg/m³",7],
    [8,"SEN0662 · PM2.5","float32",1,"µg/m³",16],
    [10,"SEN0662 · PM10","float32",1,"µg/m³",23]
  ]);
  block("Seeed-101990667",1,4,0,3,"01 04 00 00 00 03 B0 0B","01 04 06 08 90 0E 93 02 4E D2 57",[
    [0,"Seeed · Soil temperature","int16",0.01,"°C",21.92],
    [1,"Seeed · Water content","uint16",0.01,"%",37.31],
    [2,"Seeed · Conductivity","uint16",1,"µS/cm",590]
  ]);
  block("SDM320Y",1,3,12,2,"01 03 00 0C 00 02 04 08","01 03 04 42 C8 00 00 6F B5",[
    [12,"SDM320Y · Pulse width","float32",1,"ms",100]
  ]);
  return {version:1,name:"Manual examples · No field captures",cases};
})();
if (typeof module!=="undefined") module.exports=manualSuite;
