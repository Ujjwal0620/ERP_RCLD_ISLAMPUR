"use client";
import { useEffect, useMemo, useState } from "react";

type Field = {key:string;label:string;x:number;y:number;width:number;fontSize:number;color:string;weight:"normal"|"bold";align:"left"|"center"|"right";visible:boolean};
type Template = {key:string;name:string;courseMatcher:string;background:string;width:number;height:number;photo:{x:number;y:number;width:number;height:number};fields:Field[];active:boolean};
const makeTemplate=(key:string,name:string,matcher:string,file:string):Template=>({
 key,name,courseMatcher:matcher,background:"/assets/icardtemplates/"+encodeURIComponent(file),width:638,height:1011,
 photo:{x:9,y:27,width:28,height:28},
 fields:[
  {key:"name",label:"Student name",x:8,y:62,width:84,fontSize:16,color:"#111827",weight:"bold",align:"center",visible:true},
  {key:"registration",label:"Registration number",x:8,y:69,width:84,fontSize:12,color:"#111827",weight:"normal",align:"center",visible:true},
  {key:"course",label:"Course / semester",x:8,y:75,width:84,fontSize:12,color:"#111827",weight:"normal",align:"center",visible:true},
  {key:"phone",label:"Mobile number",x:8,y:81,width:84,fontSize:11,color:"#111827",weight:"normal",align:"center",visible:true},
  {key:"idCardNumber",label:"ID card number",x:8,y:86,width:84,fontSize:10,color:"#111827",weight:"normal",align:"center",visible:true}
 ],active:true
});
const initial:Template[] = [
 makeTemplate("cfk-sm-1","Coding for Kids — SM I","SM I","ID Card Sem-1.jpg"),
 makeTemplate("cfk-sm-2","Coding for Kids — SM II","SM II","ID Card Sem-2.jpg"),
 makeTemplate("cfk-sm-3","Coding for Kids — SM III","SM III","ID Card Sem-3.jpg"),
 makeTemplate("cfk-sm-4","Coding for Kids — SM IV","SM IV","ID Card Sem-4.jpg"),
 makeTemplate("cfk-sm-5","Coding for Kids — SM V","SM V","ID Card Sem-5.jpg"),
 makeTemplate("cfk-sm-6","Coding for Kids — SM VI","SM VI","ID Card Sem-6.jpg"),
 makeTemplate("robotics-1","Robotics 1st Year","ROBOTICS 1ST YEAR","ID Card Robotics 1st year.jpg"),
 makeTemplate("robotics-2","Robotics 2nd Year","ROBOTICS 2ND YEAR","ID Card Robotics 2nd year.jpg"),
 makeTemplate("robotics-3","Robotics 3rd Year","ROBOTICS 3RD YEAR","ID Card Robotics 3rd year.jpg"),
 makeTemplate("school-course","School Course","SCHOOL COURSE","ID Card School Course.jpg"),
 makeTemplate("diploma","Diploma / Other Courses","*","ID Card Diploma.jpg")
];
export default function ICardTemplateStudio(){
 const [items,setItems]=useState<Template[]>(initial),[selected,setSelected]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const current=items[selected];
 useEffect(()=>{fetch("/api/id-card-templates").then(r=>r.ok?r.json():null).then(data=>{if(data?.items?.length){const saved=data.items as Template[];const merged=initial.map(base=>{const override=saved.find(x=>x.key===base.key);return override?{...base,...override}:base});const extras=saved.filter(x=>!initial.some(base=>base.key===x.key));setItems([...merged,...extras])}}).catch(()=>{});},[]);
 const update=(patch:Partial<Template>)=>setItems(old=>old.map((x,i)=>i===selected?{...x,...patch}:x));
 const updateField=(index:number,patch:Partial<Field>)=>update({fields:current.fields.map((f,i)=>i===index?{...f,...patch}:f)});
 const save=async()=>{setBusy(true);setNotice("");try{const response=await fetch("/api/id-card-templates",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(current)});const data=await response.json();if(!response.ok)throw new Error(data.error||"Save failed");setNotice("Template settings saved.");}catch(e){setNotice(e instanceof Error?e.message:"Unable to save.");}finally{setBusy(false)}};
 const preview=useMemo(()=>current.background,[current.background]);
 return <section className="space-y-5">
  <div className="page-heading"><div><span className="eyebrow">SUPER ADMIN / PRINT CONFIGURATION</span><h1>ID Card Template Studio</h1><p>Select a course template and tune text placement, size, colour and alignment.</p></div></div>
  <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(340px,0.8fr)]">
   <div className="profile-panel space-y-4">
    <label className="block text-sm font-semibold">Course template<select className="mt-1 w-full rounded-lg border p-3" value={selected} onChange={e=>setSelected(Number(e.target.value))}>{items.map((t,i)=><option key={t.key} value={i}>{t.name}</option>)}</select></label>
    <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Template name<input className="mt-1 w-full rounded border p-2" value={current.name} onChange={e=>update({name:e.target.value})}/></label><label className="text-sm">Course matcher<input className="mt-1 w-full rounded border p-2" value={current.courseMatcher} onChange={e=>update({courseMatcher:e.target.value})}/></label><label className="text-sm sm:col-span-2">Background asset path<input className="mt-1 w-full rounded border p-2" value={current.background} onChange={e=>update({background:e.target.value})}/></label></div>
    <div className="rounded-lg border p-3"><div className="mb-2 text-sm font-semibold">Student photo box (%)</div><div className="grid grid-cols-2 gap-2 md:grid-cols-4">{(["x","y","width","height"] as const).map(key=><label key={key} className="text-xs">{key.toUpperCase()}<input type="number" min="0" max="100" className="mt-1 w-full rounded border p-2" value={current.photo[key]} onChange={e=>update({photo:{...current.photo,[key]:Number(e.target.value)}})}/></label>)}</div></div>
    <div className="text-sm font-semibold">Text fields</div>
    {current.fields.map((f,i)=><div key={f.key} className="grid grid-cols-2 gap-2 rounded-lg border p-3 md:grid-cols-4">
      <label className="col-span-2 text-xs">Field<input className="mt-1 w-full rounded border p-2 text-sm" value={f.label} onChange={e=>updateField(i,{label:e.target.value})}/></label>
      <label className="text-xs">Font size (px)<input type="number" min="6" max="48" className="mt-1 w-full rounded border p-2" value={f.fontSize} onChange={e=>updateField(i,{fontSize:Number(e.target.value)})}/></label>
      <label className="text-xs">Text colour<input type="color" className="mt-1 h-10 w-full" value={f.color} onChange={e=>updateField(i,{color:e.target.value})}/></label>
      <label className="text-xs">X position (%)<input type="number" min="0" max="100" className="mt-1 w-full rounded border p-2" value={f.x} onChange={e=>updateField(i,{x:Number(e.target.value)})}/></label>
      <label className="text-xs">Y position (%)<input type="number" min="0" max="100" className="mt-1 w-full rounded border p-2" value={f.y} onChange={e=>updateField(i,{y:Number(e.target.value)})}/></label>
      <label className="text-xs">Width (%)<input type="number" min="1" max="100" className="mt-1 w-full rounded border p-2" value={f.width} onChange={e=>updateField(i,{width:Number(e.target.value)})}/></label>
      <label className="text-xs">Alignment<select className="mt-1 w-full rounded border p-2" value={f.align} onChange={e=>updateField(i,{align:e.target.value as Field["align"]})}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.visible} onChange={e=>updateField(i,{visible:e.target.checked})}/>Visible</label>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.weight==="bold"} onChange={e=>updateField(i,{weight:e.target.checked?"bold":"normal"})}/>Bold</label>
    </div>)}
    <div className="flex flex-wrap items-center gap-3"><button disabled={busy} onClick={save} className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?"Saving…":"Save template"}</button><button onClick={()=>update({active:!current.active})} className="rounded-lg border px-4 py-3">{current.active?"Disable template":"Enable template"}</button>{notice&&<span className="text-sm">{notice}</span>}</div>
   </div>
   <aside className="profile-panel"><h2 className="mb-3 font-semibold">Background preview</h2><div className="mx-auto max-w-[280px] overflow-hidden rounded-lg border bg-slate-100"><img src={preview} alt={current.name+" background"} className="block w-full" onError={e=>{e.currentTarget.style.display="none"}}/></div><p className="mt-3 text-xs text-slate-600">Coordinates and typography are stored per template. This studio edits layout settings; final card composition and student-specific image export must be wired to the card renderer before production issuance.</p></aside>
  </div>
 </section>;
}
