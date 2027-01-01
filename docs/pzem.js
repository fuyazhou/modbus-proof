"use strict";
// ESPHome 2025.10.5, components/pzemac/pzemac.cpp, on_modbus_data.
// Values come from the operator's reference, never from the reply under test.
const PzemBlock = (() => {
  const points = [
    ["V","Voltage",0,"V",0.1], ["I","Current",1,"A",0.001],
    ["P","Active power",3,"W",0.1], ["E","Energy",5,"Wh",1],
    ["F","Frequency",7,"Hz",0.1], ["PF","Power factor",8,"1",0.01]
  ];
  function build(unitId,request,reply,values,synthetic=false) {
    const cases=points.map(([id,name,address,unit,scale],i)=>{
      const wide=[1,3,5].includes(address);
      return {id:"PZ-"+id,name,unitId,fc:4,start:0,count:10,address,
        type:wide?"uint32":"uint16",order:wide?"CDAB":"AB",scale,unit,
        expected:values[i],tolerance:0,request,reply};
    });
    return {version:1,name:synthetic?"Synthetic PZEM AC · FC04":"PZEM AC · Supplied references",cases};
  }
  // Independently chosen test values. No captured data. Energy spans both words.
  const example=()=>build(7,"07:04:00:00:00:0A:70:6B",
    "07:04:14:08:FC:09:C4:00:00:14:37:00:00:E2:40:00:01:01:F4:00:5A:00:00:34:4E",
    [230,2.5,517.5,123456,50,0.9],true);
  return {points,build,example};
})();
if (typeof module!=="undefined") module.exports=PzemBlock;
