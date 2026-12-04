const $ = (id) => document.getElementById(id);
const ui = Object.fromEntries([
  "stage","game","status","clearance","open","preview","record","clean","download","preset","shot-note",
  "hour","duration","quality","size","fps","map","point","minus","plus","reset","center","camera","lens","roll","motion","aim","location","shot-cards","reverse",
].map(id => [id,$(id)]));
const clamp = (x,min,max) => Math.min(max,Math.max(min,x));
const v = (x,y,z) => ({x,y,z});
// Positions are staged against the existing /saigon map. The cinematic move
// never modifies the live player's projection settings outside the studio iframe.
const presets = [
  {id:"pechonimex", place:"Pechonimex", name:"Trượt ngang sát lề", label:"Trượt ngang", kind:"line", aim:"fixed",
    a:v(126,1.08,-69),b:v(131.1,1.08,-65.94),look:v(141,2.8,-94),fov:48,hour:15.5, seconds:8,note:"Máy sát lề, đứng ngang xe đang chạy. Đợi một xe máy tới rồi bấm quay."},
  {id:"pechonimex-pan", place:"Pechonimex", name:"Lia từ đường tới mái trạm", label:"Lia ngang", kind:"pan",
    a:v(130,1.55,-69.5),b:v(130,1.55,-69.5),look:v(119,2.3,-94),lookEnd:v(147,2.3,-94),fov:46,hour:15.5,seconds:8,note:"Máy đứng yên, chỉ xoay đầu sang phải để hé mái cây xăng."},
  {id:"pechonimex-street",place:"Pechonimex",name:"Khung tĩnh chờ xe lướt qua",label:"Giữ khung",kind:"static",
    a:v(127,1.7,-68.3),b:v(127,1.7,-68.3),look:v(141,2.2,-92),fov:42,hour:15.5,seconds:8,note:"Không lia máy. Dễ lấy cảnh một xe lướt qua tiền cảnh để cắt vào trailer."},
  {id:"long-q9",place:"Chú Long Q9",name:"Tiến gần chỗ chú sửa xe",label:"Tiến gần",kind:"line",aim:"fixed",
    a:v(83.5,1.68,-72),b:v(86.1,1.68,-70.6),look:v(89.9,1.1,-68.15),fov:48,hour:8,seconds:8,note:"Từ góc xéo bên đường, máy tiến nhẹ. Chú Long có lịch di chuyển, đợi thấy chú trước khi bấm."},
  {id:"long-q9-hold",place:"Chú Long Q9",name:"Máy đứng tầm mắt ở điểm phía tây",label:"Giữ khung",kind:"static",
    a:v(18,1.6,-71.3),b:v(18,1.6,-71.3),look:v(23,1,-68.15),fov:47,hour:8,seconds:12,note:"Giữ nguyên khung để lấy nguyên hành động chú tấp xe hoặc sửa xe nếu chú có mặt."},
  {id:"song-xanh-gate",place:"Sông Xanh · cổng",name:"Máy thấp ngước lên thấy chung cư",label:"Ngước máy",kind:"tilt",
    a:v(187,1.62,4.4),b:v(187,1.62,4.4),look:v(194,3.7,28),lookEnd:v(194,24.5,28),fov:54,hour:15.5,seconds:8,note:"Bắt đầu ở lối xe và người đi bộ, sau đó ngước lên mặt đứng."},
  {id:"song-xanh-rise",place:"Sông Xanh · cổng",name:"Nâng máy từ cổng lên toàn cảnh",label:"Nâng máy",kind:"pedestal",
    a:v(182,2,4),b:v(182,12.6,4),look:v(200,5.6,28),lookEnd:v(200,11.6,28),fov:53,hour:15.5,seconds:8,note:"Thân máy nâng thật theo phương thẳng đứng; ống kính vẫn cố định."},
  {id:"song-xanh-pool",place:"Sông Xanh · hồ bơi",name:"Trượt êm sát mép nước",label:"Trượt sát nước",kind:"line",
    a:v(227.3,1.2,68),b:v(227.3,1.38,59.5),look:v(237,1.05,51.5),fov:50,hour:16,seconds:8,note:"Giữ mặt nước làm tiền cảnh như cú máy hồ bơi. Chờ nước và cây hiện đầy đủ."},
  {id:"song-xanh-arc",place:"Sông Xanh · hồ bơi",name:"Vòng cung nhìn ra dãy ghế",label:"Vòng cung",kind:"orbit",
    a:v(226.8,2.3,67.4),b:v(227.7,2.3,59),look:v(235,1.45,63.5),fov:48,hour:16,seconds:8,note:"Cung ngắn giữ giữa hồ trong khung, không xoay cả vòng hoặc đổi tiêu cự."},
  {id:"thi-nghe-bank",place:"Cầu Thị Nghè",name:"Lướt dọc bờ nhìn ngang thân cầu",label:"Lướt ven kênh",kind:"line",
    a:v(527,3,-282),b:v(539,3.5,-282),look:v(558,.65,-300),fov:47,hour:15.5,seconds:8,note:"Đặt kênh ở tiền cảnh, thân cầu ở giữa. Model lan can chỉ có ở bản map mới có commit cầu."},
  {id:"thi-nghe-over",place:"Cầu Thị Nghè",name:"Từ trên cao hạ xuống chỗ xe qua cầu",label:"Hạ máy",kind:"pedestal",
    a:v(540,17,-287),b:v(540,7.5,-287),look:v(559,0,-300),fov:52,hour:16,seconds:8,note:"Toàn cảnh tuyến nối hai bờ. Giữ hướng máy xuống mặt đường, không rơi xuyên nước."},
  {id:"cho-binh-tay",place:"Chợ Bình Tây",name:"Lùi dọc lòng đường trước chợ",label:"Lùi mở rộng",kind:"line",
    a:v(-5.4,4.2,-114),b:v(-5.4,7.4,-103),look:v(-7.4,2.4,-134),fov:56,hour:10,seconds:8,note:"Máy lùi dọc lòng đường, không băng qua mặt tiền bên trạm. Chờ người qua đường rồi quay."},
  {id:"cho-binh-tay-hold",place:"Chợ Bình Tây",name:"Máy tĩnh đợi người đi bộ",label:"Giữ khung",kind:"static",
    a:v(-4.7,2.65,-116),b:v(-4.7,2.65,-116),look:v(-8.4,1.7,-134),fov:60,hour:10,seconds:12,note:"Đặt máy về phía lòng đường và giữ nguyên khung, thấy người đi bộ và xe qua trạm."},
  {id:"saigon-top",place:"Lý Thái Tổ",name:"Hạ máy từ gần thẳng đứng",label:"Góc trên cao",kind:"pedestal",
    a:v(-2,45,-78),b:v(-2,32,-78),look:v(-4,0,-80),fov:51,hour:14,seconds:8,note:"Thấy hình giao lộ và luồng xe, không gắn camera vào người hay xe."},
];
// Authored outdoor set locations, plus landmarks/streets from the live city layout.
// Each move stays on one public corridor; the target can be behind the kerb.
const catalog = [
  ["Tuyến nhiệm vụ","nha-tro","Nhà trọ 59 · Hẻm 462/14",
    [-5.4,2.1,7],[-5.4,2.1,-2],[8,2.7,-11],52,9,"Lướt tới cửa hẻm", "Giữ khung mặt tiền"],
  ["Tuyến nhiệm vụ","bus06","Bus 06 · trạm Vườn Lài",
    [-4.1,2.65,12],[-4.1,3,1],[1.6,1.6,-2],54,8,"Tiến từ lòng đường", "Đợi xe tới trạm"],
  ["Tuyến nhiệm vụ","binh-tay-hall","Chợ Bình Tây · mặt tiền chợ",
    [-5.4,3.4,-137],[-5.4,3.4,-123],[-22,4,-128],55,9.5,"Trượt trước mặt chợ","Giữ toàn cảnh chợ"],
  ["Tuyến nhiệm vụ","trung-nguyet","Trung Nguyệt · góc phố",
    [71,2.2,-79],[84,2.25,-79],[77,3.2,-92],52,19,"Trượt qua biển hiệu","Giữ khung phố tối"],
  ["Tuyến nhiệm vụ","long-work","Công trường gần Chú Long",
    [99,3.4,-76],[112,3.4,-76],[121,2.4,-89],57,15,"Lướt dọc đại lộ","Giữ khung tuyến xe"],
  ["Tuyến nhiệm vụ","vinfast","Showroom VinFast",
    [160,2.45,-77],[177,2.45,-77],[168,3.3,-57],55,15,"Trượt ngang kính","Giữ khung cửa chính"],
  ["Tuyến nhiệm vụ","vinfast-lot","Bãi xe · đối diện Pechonimex",
    [131,2.6,-76],[151,2.6,-76],[140,2.2,-57],55,15,"Lướt ngang hàng xe","Giữ cảnh bãi xe"],
  ["Công viên và bờ sông","park-q10","Công viên Quận 10",
    [195,2.8,-77],[217,3.4,-77],[208,2.2,-97],58,16.5,"Lướt theo mép công viên","Giữ khung cổng"],
  ["Công viên và bờ sông","grove","Quảng trường hàng cây",
    [269,3.2,-75.8],[282,3.2,-75.8],[288,3.3,-75.5],54,16,"Tiến vào hàng cây","Giữ lối vào"],
  ["Công viên và bờ sông","river-authored","Bến sông · dạo ven nước",
    [10,3,-302],[29,3,-302],[43,2.6,-317],54,17.5,"Lướt ngang bờ sông","Giữ cảnh mặt nước"],
  ["Công viên và bờ sông","thi-nghe-deck","Cầu Thị Nghè · mặt cầu",
    [554.85,3.2,-284.5],[554.85,3.4,-298],[560,1.1,-310],57,16,"Tiến dọc làn cầu","Giữ khung dải phân cách"],
  ["Công viên và bờ sông","thi-nghe-south","Kênh Thị Nghè · bờ nam",
    [523,3.5,-279],[540,3.5,-279],[557,1.5,-299],57,17,"Trượt từ bờ tới cầu","Giữ khung hai bờ"],
  ["Trung tâm và đường phố","hoa-hung","Hòa Hưng · rào tôn và công trường",
    [-80,3.2,27.8],[-61,3.2,27.8],[-73,2.3,20],58,15.5,"Lướt ngang rào tôn","Giữ cảnh góc công trường"],
  ["Trung tâm và đường phố","ha-trieu","Hải Triều · giao lộ 3/2",
    [55,3.6,-108],[55,4.8,-90],[55,1.8,-72],58,18.5,"Tiến tới giao lộ","Giữ khung đèn và xe"],
  ["Trung tâm và đường phố","bitexco","Bitexco · Đại lộ Đông",
    [72,9,-212],[75,10,-204],[94,62,-186],63,17.5,"Mở đường chân trời Bitexco","Giữ khung tháp"],
  ["Trung tâm và đường phố","landmark","Landmark 81 · quảng trường",
    [47,9,-315],[58,12,-318],[26,99,-356],64,17,"Lộ tháp sau quảng trường","Giữ khung Landmark 81"],
  ["Trung tâm và đường phố","ben-thanh","Chợ Bến Thành · khu trung tâm",
    [326,20,-77],[340,20,-77],[361,5,-66],57,14,"Trượt trên mái phố","Giữ toàn cảnh chợ"],
  ["Trung tâm và đường phố","nguyen-hue","Phố Nguyễn Huệ",
    [452,4,16],[452,5,1],[452,2.4,-35],52,19.5,"Tiến dọc trục phố","Giữ phố lên đèn"],
  ["Trung tâm và đường phố","pasteur","Pasteur · dãy phố",
    [-16,5.5,110],[4,6.5,110],[31,2.6,111],55,16,"Lướt dọc Pasteur","Giữ khung làn xe"],
  ["Trung tâm và đường phố","bui-thi-xuan","Bùi Thị Xuân · trục dọc",
    [120,6.5,63],[120,7.5,48],[120,2.5,20],56,16.5,"Tiến giữa phố","Giữ khung đường chính"],
  ["Trung tâm và đường phố","saigon-skyline","Toàn cảnh Sài Gòn",
    [165,120,-260],[202,125,-272],[56,44,-326],57,17.5,"Lướt đường chân trời","Giữ toàn cảnh thành phố"],
];
const placeGroups = new Map([
  ["Pechonimex","Tuyến nhiệm vụ"],["Chú Long Q9","Tuyến nhiệm vụ"],["Chợ Bình Tây","Tuyến nhiệm vụ"],
  ["Sông Xanh · cổng","Tuyến nhiệm vụ"],["Sông Xanh · hồ bơi","Công viên và bờ sông"],
  ["Cầu Thị Nghè","Công viên và bờ sông"],["Lý Thái Tổ","Trung tâm và đường phố"],
]);
for (const [group,id,place,start,end,look,fov,hour,move,hold] of catalog) {
  placeGroups.set(place,group);
  const a=v(...start), b=v(...end), target=v(...look);
  presets.push({id,place,name:move,label:move,kind:"line",a,b,look:target,fov,hour,seconds:8,
    note:"Cú lướt giữ tiêu cự cố định. Bấm xem trước một lượt để chờ cảnh tải và kiểm tra khung."});
  presets.push({id:id+"-hold",place,name:hold,label:hold,kind:"static",a,b:a,look:target,fov,hour,seconds:12,
    note:"Máy đứng yên; xe và NPC tiếp tục chạy trong game."});
}
for(const [id,up,duration] of [["bitexco",170,12],["landmark",240,12],["vinfast",9,8],["nguyen-hue",12,8]]){
  const p=presets.find(s=>s.id===id);
  presets.push({...p,id:id+"-tilt",name:"Ngước từ phố lên cao",label:"Ngước máy",kind:"tilt",b:p.a,
    look:{...p.look,y:2.2},lookEnd:{...p.look,y:up},seconds:duration,note:"Máy đứng một chỗ, lia từ thấp lên; không đổi FOV."});
}

const view = {x:0,z:0,scale:.26};
let shot, bridge, roads = [], loadToken = 0, shotStart = 0, timer = 0, deadline = 0, reversed=false;
let recorder, blobUrl, waiting = false, arming = false, mapRAF = 0;
const mapContext = ui.map.getContext("2d");
const status = (s) => { ui.status.textContent = s; };
const duration = () => Number(ui.duration.value || 8) * 1000;
const size = () => Number(ui.size.value);
const filename = () => "SCAMMAZE-" + shot.id + "-" + new Date().toISOString().slice(0,19).replace(/:/g,"-");
function fitStage() {
  const h = size(), w = h*16/9;
  const s = Math.min(ui.stage.clientWidth/w,ui.stage.clientHeight/h);
  Object.assign(ui.game.style,{width:w+"px",height:h+"px",transform:"scale("+s+")"});
}
new ResizeObserver(fitStage).observe(ui.stage);
for(const group of new Set(placeGroups.values())){
  const optgroup=document.createElement("optgroup");optgroup.label=group;
  for(const [place,section] of placeGroups)if(section===group){
    const option=document.createElement("option");option.value=place;option.textContent=place;optgroup.append(option);
  }
  ui.location.append(optgroup);
}
const freeOption=document.createElement("option");
freeOption.value="Điểm tự chọn";freeOption.textContent="Điểm tự chọn trên map";freeOption.hidden=true;
ui.location.append(freeOption);
ui.location.value=presets[0].place;
function loadPlace(){
  const options=presets.filter(p=>p.place===ui.location.value);
  ui.preset.replaceChildren();ui["shot-cards"].replaceChildren();
  for(const p of options){
    const o=document.createElement("option");o.value=p.id;o.textContent=p.name;ui.preset.append(o);
    const card=document.createElement("button");card.type="button";card.textContent=p.label;card.dataset.shot=p.id;
    card.onclick=()=>{if(!busy()){ui.preset.value=p.id;usePreset();}};
    ui["shot-cards"].append(card);
  }
  usePreset();
}
for (const key of ["a","b","look","lookEnd"]) {
  const field=document.createElement("fieldset");
  field.id="pose-"+key;
  field.innerHTML="<legend>"+({a:"Máy A",b:"Máy B",look:"Điểm nhìn",lookEnd:"Nhìn cuối"}[key])+"</legend>"+
    ["x","y","z"].map(axis=>`<label>${axis.toUpperCase()}<input aria-label="${key} ${axis}" type="number" step=".1" id="${key}-${axis}"></label>`).join("");
  ui.camera.append(field);
  for(const axis of ["x","y","z"]) $(key+"-"+axis).addEventListener("input",e=>{
    if(e.target.value!=="" && Number.isFinite(+e.target.value)){
      shot[key][axis]=clamp(+e.target.value,axis==="y"?-5:-4000,axis==="y"?240:4000);
      shotStart=0; drawSoon();
    }
  });
}
function syncInputs() {
  for(const key of ["a","b","look","lookEnd"]) for(const axis of ["x","y","z"]) $(key+"-"+axis).value=shot[key][axis].toFixed(2);
  ui.hour.value=shot.hour; ui.lens.value=shot.fov; ui.roll.value=shot.roll;
}
function usePreset() {
  shot=structuredClone(presets.find(p=>p.id===ui.preset.value)||presets[0]);
  const hasEnd=!!shot.lookEnd;
  shot.hasLookEnd=hasEnd;
  shot.lookEnd??={...shot.look};
  shot.roll=0;shotStart=0;reversed=false;
  ui.motion.value=shot.kind==="static"?"hold":"slide";ui.aim.value=shot.aim??"look";
  ui.duration.value=String(shot.seconds);
  ui.reverse.setAttribute("aria-pressed",String(reversed));
  $("pose-lookEnd").hidden=!hasEnd;
  ui.point.querySelector('[value="lookEnd"]').hidden=!hasEnd;
  if(!hasEnd&&ui.point.value==="lookEnd")ui.point.value="look";
  for(const card of ui["shot-cards"].children)card.setAttribute("aria-pressed",String(card.dataset.shot===shot.id));
  ui["shot-note"].textContent=shot.note;
  syncInputs();applyTime();checkClearance();drawSoon();
}
function applyTime() {
  if(bridge){bridge.engine.setAutoCycle?.(false);bridge.engine.setTimeOfDay?.(shot.hour);}
}
for(const [field,min,max] of [["hour",0,23.9],["lens",20,80],["roll",-20,20]]) ui[field].addEventListener("input",()=>{
  if(ui[field].value==="")return;
  shot[field==="lens"?"fov":field]=clamp(+ui[field].value,min,max);
  if(field==="hour") applyTime();
});
ui.location.onchange=loadPlace;
ui.preset.onchange=usePreset;
ui.reverse.onclick=()=>{
  if(busy())return;
  reversed=!reversed;shotStart=0;
  ui.reverse.setAttribute("aria-pressed",String(reversed));drawSoon();
};
function rpoint(p) {
  return [ui.map.width/2+(p.x-view.x)*view.scale,ui.map.height/2+(p.z-view.z)*view.scale];
}
function redraw() {
  mapRAF=0;
  const g=mapContext,w=ui.map.width,h=ui.map.height;
  g.fillStyle="#141c20"; g.fillRect(0,0,w,h);
  const grid=100;
  g.strokeStyle="#27343a";g.lineWidth=1;g.beginPath();
  for(let k=Math.ceil((view.x-w/2/view.scale)/grid);k<=(view.x+w/2/view.scale)/grid;k++){
    const [x]=rpoint(v(k*grid,0,0));g.moveTo(x,0);g.lineTo(x,h);
  }
  for(let k=Math.ceil((view.z-h/2/view.scale)/grid);k<=(view.z+h/2/view.scale)/grid;k++){
    const [,z]=rpoint(v(0,0,k*grid));g.moveTo(0,z);g.lineTo(w,z);
  }
  g.stroke();
  for(const type of [false,true]){
    g.strokeStyle=type?"#92aaa1":"#4b6262";g.lineWidth=type?1.5:1;g.beginPath();
    for(const r of roads) if((r.width>6)===type){g.moveTo(...rpoint(r.start));g.lineTo(...rpoint(r.end));}
    g.stroke();
  }
  const [ax,az]=rpoint(shot.a),[bx,bz]=rpoint(shot.b),[tx,tz]=rpoint(shot.look);
  g.strokeStyle="#f3d78c";g.lineWidth=2;g.beginPath();g.moveTo(ax,az);
  for(let i=1;i<=24;i++)g.lineTo(...rpoint(sampleShot(i/24).position));
  g.stroke();
  g.setLineDash([5,4]);g.strokeStyle="#81cbbb";g.beginPath();g.moveTo(ax,az);g.lineTo(tx,tz);g.stroke();g.setLineDash([]);
  g.font="bold 13px system-ui";
  for(const [x,y,t,color] of [[ax,az,"A","#f3d78c"],[bx,bz,"B","#ffd3b0"],[tx,tz,"✛","#81cbbb"]]){
    g.fillStyle=color;g.beginPath();g.arc(x,y,4.5,0,2*Math.PI);g.fill();g.fillText(t,x+8,y-5);
  }
  const labels=[...placeGroups.keys()].map(place=>presets.find(p=>p.place===place))
    .filter(p=>p&& !["Bãi xe · đối diện Pechonimex","Cầu Thị Nghè · mặt cầu","Sông Xanh · hồ bơi"].includes(p.place))
    .map(p=>[p.place,p.look.x,p.look.z]);
  g.font="11px system-ui";g.fillStyle="#c3d2ce";
  if(view.scale>1.2) for(const [text,x,z] of labels){const [a,b]=rpoint(v(x,0,z));g.fillText(text,a+6,b+14);}
  g.fillStyle="#acbdb8";g.fillText("N ↑   "+(roads.length?roads.length+" đoạn làn thật":"Đợi game tải để hiện mạng đường"),12,18);
}
function drawSoon(){ if(!mapRAF)mapRAF=requestAnimationFrame(redraw); }
function fullMap(){
  if(roads.length){
    const ends=roads.flatMap(r=>[r.start,r.end]);
    const limits=ends.reduce((b,p)=>[Math.min(b[0],p.x),Math.max(b[1],p.x),Math.min(b[2],p.z),Math.max(b[3],p.z)],[Infinity,-Infinity,Infinity,-Infinity]);
    view.x=(limits[0]+limits[1])/2;view.z=(limits[2]+limits[3])/2;
    view.scale=clamp(Math.min(590/Math.max(1,limits[1]-limits[0]),355/Math.max(1,limits[3]-limits[2])),.03,11);
  }else Object.assign(view,{x:105,z:-32,scale:1.2});
  drawSoon();
}
function mapXY(e){const r=ui.map.getBoundingClientRect();return [(e.clientX-r.left)*ui.map.width/r.width,(e.clientY-r.top)*ui.map.height/r.height];}
function zoom(k,x=ui.map.width/2,z=ui.map.height/2){
  const next=clamp(view.scale*k,.03,18),r=1/view.scale-1/next;
  view.x+=(x-ui.map.width/2)*r;view.z+=(z-ui.map.height/2)*r;view.scale=next;drawSoon();
}
ui.plus.onclick=()=>zoom(1.5); ui.minus.onclick=()=>zoom(1/1.5); ui.reset.onclick=fullMap;
ui.center.onclick=()=>{Object.assign(view,{x:shot.a.x,z:shot.a.z,scale:5});drawSoon();};
ui.map.addEventListener("wheel",e=>{e.preventDefault();zoom(e.deltaY<0?1.24:1/1.24,...mapXY(e));},{passive:false});
let drag;
ui.map.onpointerdown=e=>{if(e.button!==0)return;const p=mapXY(e);drag={id:e.pointerId,from:p,last:p,moved:false};ui.map.setPointerCapture(e.pointerId);};
ui.map.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;const p=mapXY(e);
  if(Math.hypot(p[0]-drag.from[0],p[1]-drag.from[1])>4)drag.moved=true;
  if(drag.moved){view.x-=(p[0]-drag.last[0])/view.scale;view.z-=(p[1]-drag.last[1])/view.scale;drawSoon();}
  drag.last=p;
};
ui.map.onpointerup=e=>{if(!drag||drag.id!==e.pointerId)return;
  if(!drag.moved && !busy()){
    const p=mapXY(e),x=view.x+(p[0]-ui.map.width/2)/view.scale,z=view.z+(p[1]-ui.map.height/2)/view.scale;
    if(ui.point.value==="setup")makeLocalShot(x,z);
    else {const target=shot[ui.point.value];target.x=x;target.z=z;syncInputs();shotStart=0;drawSoon();}
  }
  drag=undefined;
};
ui.map.onpointercancel=()=>{drag=undefined;};
function makeLocalShot(x,z){
  let best;
  for(const r of roads){
    const dx=r.end.x-r.start.x,dz=r.end.z-r.start.z,length=Math.hypot(dx,dz);
    if(length<5)continue;
    const projected=clamp(((x-r.start.x)*dx+(z-r.start.z)*dz)/length,0,length);
    const d=Math.hypot(x-(r.start.x+dx*projected/length),z-(r.start.z+dz*projected/length));
    if(!best||d<best.d)best={r,dx:dx/length,dz:dz/length,length,projected,d};
  }
  const place=freeOption.value;
  const origin=presets.findIndex(p=>p.place===place);if(origin>=0)presets.splice(origin,1);
  if(best&&best.d<=32){
    const {r,dx,dz,length,projected}=best;
    const from=clamp(projected-5,0,length-4),to=Math.min(length,from+9);
    const along=(s,y)=>v(r.start.x+s*dx,y,r.start.z+s*dz);
    presets.push({id:"tu-chon",place,name:"Lướt làn xe gần nhất",label:"Lướt phố",kind:"line",
      a:along(from,3.4),b:along(to,4.6),look:along(to+12,2),fov:54,hour:shot.hour,seconds:8,
      note:"Máy đi theo làn có thật gần điểm vừa bấm. Bấm xem trước để kiểm tra khung."});
  } else {
    presets.push({id:"tu-chon",place,name:"Quay từ trên cao",label:"Hạ máy",kind:"pedestal",
      a:v(x,100,z),b:v(x,80,z),look:v(x,0,z-.6),fov:51,hour:shot.hour,seconds:8,
      note:"Không có làn xe gần điểm này; mặc định quay từ trên cao. Có thể chỉnh điểm A/B."});
  }
  freeOption.hidden=false;ui.location.value=place;loadPlace();
  Object.assign(view,{x,z,scale:3.2});drawSoon();
}
function busy(){return waiting||arming||Boolean(recorder);}
function buttons(){
  ui.open.disabled=busy();
  for(const x of [ui.preview,ui.clean]) x.disabled=!bridge||busy();
  ui.record.disabled=!bridge||waiting||arming||(!recorder&&(!window.MediaRecorder||!bridge.canvas.captureStream));
  for(const x of [ui.location,ui.preset,ui.reverse,...ui["shot-cards"].children,ui.hour,ui.lens,ui.roll,ui.duration,ui.quality,ui.size,ui.fps,ui.motion,ui.aim,...ui.camera.querySelectorAll("input")])x.disabled=Boolean(recorder)||arming;
  ui.record.textContent=recorder?"■ Dừng & lưu":"● Quay & tải file";
  ui.record.toggleAttribute("data-live",Boolean(recorder));
}
function sampleShot(t){
  const {a,b,look,kind,lookEnd}=shot;
  const mix=(p,q,k)=>p+(q-p)*k;
  let x=mix(a.x,b.x,t), y=mix(a.y,b.y,t), z=mix(a.z,b.z,t);
  if(kind==="orbit"){
    const dx=a.x-look.x,dz=a.z-look.z,ex=b.x-look.x,ez=b.z-look.z;
    const r0=Math.hypot(dx,dz),r1=Math.hypot(ex,ez);
    if(r0>.12&&r1>.12){
      const start=Math.atan2(dz,dx),end=Math.atan2(ez,ex);
      const delta=Math.atan2(Math.sin(end-start),Math.cos(end-start));
      const angle=start+delta*t,r=mix(r0,r1,t);
      x=look.x+Math.cos(angle)*r;z=look.z+Math.sin(angle)*r;
    }
  }
  const target=shot.hasLookEnd?v(mix(look.x,lookEnd.x,t),mix(look.y,lookEnd.y,t),mix(look.z,lookEnd.z,t)):look;
  return {position:v(x,y,z),target};
}
// Preview warning only. These are ground footprints without reliable roof
// heights, so take no action on an aerial shot and never disable recording.
function checkClearance(){
  ui.clearance.hidden=true;
  const e=bridge?.engine;
  if(!e)return;
  const walls=[...(e.citySolids??[]),...(e.street?.solids??[]),...(e.districts?.solids??[])]
    .filter(r=>r.x1-r.x0>=2.5&&r.z1-r.z0>=2.5);
  for(let i=0;i<=24;i++){
    const {position:p}=sampleShot(ui.motion.value==="hold"?(reversed?1:0):i/24);
    if(p.y>8)continue;
    if(walls.some(r=>p.x>r.x0-.15&&p.x<r.x1+.15&&p.z>r.z0-.15&&p.z<r.z1+.15)){
      ui.clearance.hidden=false;
      return;
    }
  }
}
function positionCamera(e) {
  if(!shot)return;
  const elapsed=shotStart?clamp((performance.now()-shotStart)/duration(),0,1):0;
  const cursor=ui.motion.value==="hold"?0:elapsed*elapsed*(3-2*elapsed);
  const t=reversed?1-cursor:cursor;
  const {position:{x,y,z},target}=sampleShot(t);
  e.feet.set(x,.16,z);
  e.camera.position.set(x,y,z);
  const aim=ui.aim.value==="fixed"&&shot.kind!=="pan"&&shot.kind!=="tilt"?shot.a:{x,y,z};
  const dx=target.x-aim.x,dy=target.y-aim.y,dz=target.z-aim.z;
  const horizontal=Math.hypot(dx,dz);
  if(Math.hypot(horizontal,dy)>1e-4){
    e.yaw=horizontal>1e-4?Math.atan2(-dx,-dz):e.yaw||0;
    e.pitch=Math.atan2(dy,horizontal);
  }
  e.camera.rotation.set(e.pitch||0,e.yaw||0,shot.roll*Math.PI/180,"YXZ");
  if(e.camera.fov!==shot.fov||e.camera.zoom!==1){e.camera.fov=shot.fov;e.camera.zoom=1;e.camera.updateProjectionMatrix();}
}
function unplug() {
  if(bridge) {
    const {engine,oldSync,oldProjection,canvas,loss,css,win,resize,oldLens}=bridge;
    win.removeEventListener("resize",resize);
    engine.syncCamera=oldSync;
    engine.camera.updateProjectionMatrix=oldProjection;
    Object.assign(engine.camera,oldLens);
    oldProjection.call(engine.camera);
    canvas.removeEventListener("webglcontextlost",loss); css.remove();
  }
  bridge=undefined;
}
/** Bound real GPU render size, not merely the encoded copy. FitStage keeps the
 * logical iframe at 720p or 1080p. Retina must not inflate the drawing buffer. */
function capCapturePixels(engine){
  const r=engine.renderer,dpr=r.getPixelRatio?.();
  if(!Number.isFinite(dpr)||dpr<=1.00001)return;
  r.setPixelRatio(1);
  engine.composer?.setPixelRatio?.(1);
  const c=r.domElement;
  engine.postPass?.uniforms?.uPixel?.value?.set(1/c.width,1/c.height);
}
async function open(){
  clearTimeout(timer); shotStart=0; unplug(); const token=++loadToken;
  const {position:a,target}=sampleShot(reversed?1:0), h=shot.hour;
  const yaw=Math.atan2(a.x-target.x,a.z-target.z);
  const url=new URL("./saigon",location.href);
  url.search=new URLSearchParams({debug:"1",hud:"0",weather:"clear",quality:ui.quality.value,
    hour:String(h),t:a.x+","+a.z,ty:".16",yaw:String(yaw),pitch:"0",core:"0",studioLoad:String(token)}).toString();
  fitStage(); ui.game.src=url.href; waiting=true;buttons();status("Đang mở /saigon. Chờ hiện hình, đừng quay lúc game đang tải…");
  const started=performance.now();
  while(token===loadToken&&performance.now()-started<105000){
    await new Promise(r=>setTimeout(r,280));
    let win, doc, debug, engine, canvas;
    try{win=ui.game.contentWindow;doc=ui.game.contentDocument;debug=win?.__saigonEngine; engine=debug?.engine;canvas=engine?.renderer?.domElement;}catch{break;}
    if(!engine||!doc||!canvas?.isConnected||!canvas.width||typeof engine.syncCamera!=="function")continue;
    if(engine.renderer.getContext().isContextLost())break;
    if(!(debug.getRenderStats?.()?.calls>0))continue;
    const css=doc.createElement("style");
    css.textContent="html,body{background:#000!important;overflow:hidden!important;cursor:none!important}body *{visibility:hidden!important}canvas[data-studio-feed]{visibility:visible!important;cursor:none!important}";
    doc.head.append(css);canvas.dataset.studioFeed="true";
    const oldSync=engine.syncCamera, camera=engine.camera;
    const oldProjection=camera.updateProjectionMatrix,oldLens={fov:camera.fov,zoom:camera.zoom};
    // Do not use the gameplay camera's breathing/bob, and block its later FOV
    // easing (including the 64° restore after syncCamera and NPC conversation zoom).
    engine.syncCamera=function(){positionCamera(this);};
    camera.updateProjectionMatrix=function(...args){
      this.fov=shot.fov;this.zoom=1;
      return oldProjection.apply(this,args);
    };
    const resize=()=>capCapturePixels(engine);
    win.addEventListener("resize",resize);
    resize();
    const loss=()=>{clearTimeout(timer);if(recorder)stop();unplug();waiting=false;arming=false;buttons();status("WebGL mất kết nối. Chọn Low hoặc 720p rồi bấm Mở game lại.");};
    canvas.addEventListener("webglcontextlost",loss);
    bridge={engine,canvas,oldSync,oldProjection,oldLens,loss,css,win,resize};applyTime();positionCamera(engine);
    roads=Array.from(engine.traffic?.graph?.edges?.values()||[]).filter(r=>[r.start?.x,r.start?.z,r.end?.x,r.end?.z,r.width].every(Number.isFinite));
    fullMap();waiting=false;buttons();checkClearance();
    status(`Camera sẵn sàng · canvas ${canvas.width}×${canvas.height}. Chờ xe/người vào khung rồi bấm quay.`);return;
  }
  if(token===loadToken){waiting=false;buttons();status("Chưa nhận được canvas game. Thử Chrome + 720p/Low, rồi bấm Mở game lại. Studio không xuất màn tải.");}
}
ui.open.onclick=open;
for(const id of ["quality","size"])ui[id].onchange=()=>{
  fitStage();
  if(bridge)status("Bấm Mở game để áp dụng cấu hình vừa chọn.");
};
ui.preview.onclick=()=>{if(bridge&&!busy()){checkClearance();shotStart=performance.now();status("Đang xem đường máy A → B, chưa ghi file.");}};
ui.clean.onclick=async()=>{
  if(!bridge||busy())return;
  try{await ui.stage.requestFullscreen();shotStart=performance.now()+2000;}
  catch{status("Trình duyệt không cho toàn màn hình. Quay & tải file vẫn không dính giao diện.");}
};
function captureTypes(height,fps){
  // Explicit AVC avoids browsers choosing VP9 inside a generic MP4, which can
  // be much slower to encode while the game and recorder share one machine.
  const level=height>1100?"33":height>750?"2A":fps===60?"20":"1F";
  return [`video/mp4;codecs=avc1.4200${level}`,"video/webm;codecs=vp8","video/mp4","video/webm"];
}
function stop(){if(recorder?.state==="recording"){clearTimeout(timer);recorder.stop();}}
async function record(){
  if(recorder){stop();return;}
  if(!bridge||busy())return;
  checkClearance();
  const armedBridge=bridge;
  const source=armedBridge.canvas; let stream;
  // Preview may have left the camera at B. Present A before starting the recorder.
  arming=true;buttons();shotStart=0;
  positionCamera(armedBridge.engine);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  arming=false;
  if(bridge!==armedBridge){buttons();return;}
  try{
    const fps=ui.fps.value==="30"?30:60;
    const mimeType=captureTypes(source.height,fps).find(t=>MediaRecorder.isTypeSupported(t));
    if(!mimeType)throw Error("Chrome không báo codec xuất video được hỗ trợ.");
    stream=source.captureStream(fps);
    const baseRate=source.height>1100?19_000_000:source.height>840?13_000_000:8_000_000;
    const active=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:Math.round(baseRate*(fps===60?1.5:1))});
    const parts=[],name=filename(); let error="";
    active.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
    active.onerror=e=>{error=e.error?.message||"Bộ ghi video gặp lỗi.";if(active.state==="recording")active.stop();};
    active.onstop=()=>{
      stream.getTracks().forEach(track=>track.stop());
      recorder=undefined;buttons();
      if(error||!parts.length){status(error||"Không có khung hình video để lưu. Thử giảm đồ họa rồi quay lại.");return;}
      const type=active.mimeType||mimeType,ext=type.includes("mp4")?"mp4":"webm";
      if(blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl=URL.createObjectURL(new Blob(parts,{type}));
      ui.download.href=blobUrl;ui.download.download=name+"."+ext;ui.download.hidden=false;ui.download.click();
      if(bridge)status(`Đã xuất ${ext.toUpperCase()}, ${source.width}×${source.height}. Mục tiêu ${fps} FPS; clip không ghi âm.`);
    };
    recorder=active; active.start(250);
    shotStart=performance.now();deadline=shotStart+duration();buttons();
    status(`Đang quay · mục tiêu ${fps} FPS. Bấm Dừng để lấy đoạn ngắn hơn.`);
    timer=setTimeout(stop,Math.max(0,deadline-performance.now()));
  }catch(e){stream?.getTracks().forEach(track=>track.stop());recorder=undefined;buttons();status("Không bắt đầu quay được: "+e.message);}
}
ui.record.onclick=record;
window.addEventListener("pagehide",()=>{clearTimeout(timer);stop();unplug();if(blobUrl)URL.revokeObjectURL(blobUrl);});
loadPlace();fullMap();fitStage();buttons();
