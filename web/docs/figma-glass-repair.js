// Pending Figma Plugin API repair. Execute in the target file through use_figma.
await Promise.all(['Regular','Medium','SemiBold'].map(style=>figma.loadFontAsync({family:'Geist',style})));
const V={"canvas":"VariableID:2:4","ink":"VariableID:2:6","muted":"VariableID:2:8","primary":"VariableID:2:10","nav":"VariableID:2:12","white":"VariableID:2:14","mint":"VariableID:2:16","success":"VariableID:2:18","amber":"VariableID:2:20","warning":"VariableID:2:22","space/8":"VariableID:2:23","space/16":"VariableID:2:24","space/24":"VariableID:2:25","radius/control":"VariableID:2:26","radius/surface":"VariableID:2:27"}, S={"Display":"S:499739c26300376d213aea95b2d2ae98a9fcdd19,","Title":"S:6483d829c61ab8d66f696d693946db932821fcd1,","Section":"S:d644aac44018ae2e81d446b51e2b543e17c3d0d4,","Body":"S:6f818fe2eeb9a335608875c99d6e5b2329526e3b,","Label":"S:99bff3d41bae0662a373eded426056c122a8e640,","Caption":"S:0998e4c3a5e85ca1bb4d9d0e75eed4014e2587ee,","Metric":"S:edf01e6b5b400bc44c088c135d92cd00facf311c,"};
const vars=Object.fromEntries(await Promise.all(Object.entries(V).map(async([k,id])=>[k,await figma.variables.getVariableByIdAsync(id)])));
const paint=(name,opacity=1)=>figma.variables.setBoundVariableForPaint({type:'SOLID',color:{r:1,g:1,b:1},opacity},'color',vars[name]);
const created=[];
const track=n=>{created.push(n.id);return n};
function stack(parent,name,dir='VERTICAL',w=100,gap=16,pad=0){
 const n=track(figma.createAutoLayout(dir));n.name=name;n.fills=[];n.itemSpacing=gap;n.paddingLeft=n.paddingRight=n.paddingTop=n.paddingBottom=pad;n.resize(w,10);n.primaryAxisSizingMode='AUTO';n.counterAxisSizingMode='FIXED';if(parent)parent.appendChild(n);return n;
}
async function txt(parent,value,style='Body',color='ink',width){
 const n=track(figma.createText());n.name=value.slice(0,45);await n.setTextStyleIdAsync(S[style]);n.characters=value;n.fills=[paint(color)];n.textAutoResize='WIDTH_AND_HEIGHT';parent.appendChild(n);if(width){n.resize(width,n.height);n.textAutoResize='HEIGHT';}return n;
}
function glass(n,alpha=.76){n.fills=[paint('white',alpha)];n.strokes=[paint('white',.92)];n.strokeWeight=1;n.setBoundVariable('cornerRadius',vars['radius/surface']);n.effects=[{type:'BACKGROUND_BLUR',radius:24,visible:true},{type:'DROP_SHADOW',color:{r:.1,g:.2,b:.35,a:.09},offset:{x:0,y:12},radius:36,spread:-8,visible:true,blendMode:'NORMAL'}];}
const paths={grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',box:'<path d="m12 3 9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2m2-16a3 3 0 0 1 0 6m2 4a5 5 0 0 1 2 4v2"/>',receipt:'<path d="M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8M8 12h8M8 16h4"/>',bottle:'<path d="M9 3h6v4a5 5 0 0 1 3 5v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-7a5 5 0 0 1 3-5zM6 13h12"/>',truck:'<path d="M3 5h12v12H3zM15 9h4l3 4v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M16 10h5v5h-5zM3 8V5l13-3"/>',settings:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',arrow:'<path d="M7 17 17 7M7 7h10v10"/>',plus:'<path d="M12 5v14M5 12h14"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',compass:'<circle cx="12" cy="12" r="10"/><path d="m16 8-2 6-6 2 2-6z"/>'};
function icon(parent,type,color='#526781',size=18){const n=track(figma.createNodeFromSvg('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="'+color+'" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+paths[type]+'</svg>'));n.name='Icon/'+type;n.resize(size,size);parent.appendChild(n);return n;}
const navGroups=[['Principal',[['Resumen','grid'],['Clientes','users'],['Ventas','receipt'],['Cotizaciones','receipt']]],['Operación',[['Alquileres','bottle'],['Botellas','bottle'],['Inventario','box'],['Almacenes','box'],['Entregas','truck'],['Reparto','truck'],['Devoluciones','truck'],['Mantenimiento','settings']]],['Administración',[['Cobros','wallet'],['Caja','wallet'],['Compras','receipt'],['Reportes','grid'],['Configuración','settings'],['Mi acceso','users']]]];

const changed=[];
const page=figma.currentPage;
const navPaint={type:'SOLID',color:{r:.20,g:.31,b:.46}};
for(const n of page.findAllWithCriteria({types:['FRAME','COMPONENT','INSTANCE']})){
 if(n.name==='Empresa'||n.name.startsWith('Nav/')&&n.fills.length){n.fills=[navPaint];changed.push(n.id);}
 if(n.type==='COMPONENT'&&n.name==='Sidebar'){
  n.itemSpacing=12;
  for(const row of n.findAll(x=>x.type==='FRAME'&&x.name.startsWith('Nav/'))){row.paddingTop=row.paddingBottom=5;changed.push(row.id);}
  changed.push(n.id);
 }
 if(n.parent.type==='PAGE'&&n.width===1440&&n.name!=='Sistema / Componentes'){n.resize(1440,1080);changed.push(n.id);}
}
return {mutatedNodeIds:changed};
