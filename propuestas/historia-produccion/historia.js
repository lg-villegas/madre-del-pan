// Imagen 1080x1920 para historias de WhatsApp con la producción del día.
// datos: { titulo, fechaTxt, grupos:[{ hora, nota, items:[{ nombre, precio, nota }] }], pie:[...] }
// estilo: "miga" (fondo claro cálido) o "pizarra" (fondo oscuro con dorado).
const PALETAS = {
  miga:    { fondo:"#f6efe6", fondo2:"#efe3d3", tinta:"#2a2118", suave:"#5a4c3f", marca:"#7a4a21", acento:"#a3540e", dorado:"#e8b668", tarjeta:"#ffffff", linea:"#e4d8c9", pill:"#7a4a21", pillTxt:"#ffffff" },
  pizarra: { fondo:"#2a2118", fondo2:"#352a1f", tinta:"#f6efe6", suave:"#cdbca6", marca:"#e8b668", acento:"#e8b668", dorado:"#e8b668", tarjeta:"rgba(246,239,230,0.06)", linea:"rgba(232,182,104,0.25)", pill:"#e8b668", pillTxt:"#2a2118" },
};
function dibujarHistoria(cv, datos, estilo="miga", fuentes={ titulo:"Lora", texto:"system-ui, Roboto, sans-serif" }){
  const W=1080, H=1920, c=cv.getContext("2d"), P=PALETAS[estilo];
  cv.width=W; cv.height=H;
  const F=(peso,tam,fam)=>`${peso} ${tam}px ${fam}`;
  // Fondo con un degradado suave, como luz de horno.
  const g=c.createLinearGradient(0,0,0,H); g.addColorStop(0,P.fondo); g.addColorStop(1,P.fondo2);
  c.fillStyle=g; c.fillRect(0,0,W,H);
  // Espigas sutiles en las esquinas (detalle dorado).
  const espiga=(x,y,rot,esc)=>{ c.save(); c.translate(x,y); c.rotate(rot); c.scale(esc,esc); c.strokeStyle=P.dorado; c.globalAlpha=estilo==="miga"?0.55:0.35; c.lineWidth=5; c.lineCap="round";
    c.beginPath(); c.moveTo(0,0); c.lineTo(0,-260); c.stroke();
    for(let i=0;i<6;i++){ const yy=-60-i*36; c.beginPath(); c.ellipse(-20,yy,13,30,-0.6,0,Math.PI*2); c.stroke(); c.beginPath(); c.ellipse(20,yy,13,30,0.6,0,Math.PI*2); c.stroke(); }
    c.restore(); };
  espiga(70,420,-0.35,1); espiga(W-70,H-300,Math.PI-0.35,1);

  // Zona segura: WhatsApp tapa ~ 210 px arriba y ~ 260 abajo.
  let y=250;
  // Marca: círculo con iniciales + nombre.
  c.fillStyle=P.marca; c.beginPath(); c.arc(W/2,y+40,40,0,Math.PI*2); c.fill();
  c.fillStyle=estilo==="miga"?"#fff":"#2a2118"; c.font=F(700,30,fuentes.texto); c.textAlign="center"; c.textBaseline="middle"; c.fillText("MP",W/2,y+41);
  y+=112; c.fillStyle=P.marca; c.font=F(600,34,fuentes.titulo); c.fillText("Madre del Pan",W/2,y);
  y+=96; c.fillStyle=P.tinta; c.font=F(700,92,fuentes.titulo); c.fillText(datos.titulo,W/2,y);
  y+=74; c.fillStyle=P.suave; c.font=F(400,40,fuentes.texto); c.fillText(datos.fechaTxt,W/2,y);
  y+=56;
  // Lista: se ajusta el alto de fila para que todo quepa hasta el pie.
  const nItems=datos.grupos.reduce((a,gr)=>a+gr.items.length,0), nGr=datos.grupos.length;
  const pieY=H-290, disp=pieY-y-110;
  const esc=Math.min(1, disp/(nItems*96+nGr*104+40));
  const fila=96*esc, cab=104*esc, tam=Math.round(44*Math.max(esc,0.78));
  const x0=110, x1=W-110;
  for(const gr of datos.grupos){
    y+=cab;
    // Cabecera de tanda: píldora con la hora + nota.
    c.textAlign="left"; c.font=F(700,Math.round(40*Math.max(esc,0.8)),fuentes.texto);
    const ht=gr.hora, hw=c.measureText(ht).width+56, ph=Math.round(64*Math.max(esc,0.8));
    c.fillStyle=P.pill; rr(c,x0,y-ph+12,hw,ph,ph/2); c.fill();
    c.fillStyle=P.pillTxt; c.fillText(ht,x0+28,y-ph/2+14);
    if(gr.nota){ c.fillStyle=P.acento; c.font=F("italic 400",Math.round(38*Math.max(esc,0.8)),fuentes.titulo); c.fillText(gr.nota,x0+hw+22,y-ph/2+14); }
    for(const it of gr.items){
      y+=fila;
      c.strokeStyle=P.linea; c.lineWidth=2; c.beginPath(); c.moveTo(x0,y+fila*0.32); c.lineTo(x1,y+fila*0.32); c.stroke();
      c.textAlign="left"; c.fillStyle=P.tinta; c.font=F(600,tam,fuentes.texto);
      let nom=it.nombre; while(c.measureText(nom).width>x1-x0-200 && nom.length>4) nom=nom.slice(0,-2)+"…";
      c.fillText(nom,x0,y-fila*0.12);
      if(it.precio){ c.textAlign="right"; c.fillStyle=P.acento; c.font=F(700,tam,fuentes.texto); c.fillText("$"+Number(it.precio).toLocaleString("es-CL"),x1,y-fila*0.12); }
    }
  }
  // Pie: cómo pedir, dirección y horario de atención.
  c.textAlign="center"; c.fillStyle=P.marca; c.font=F("italic 600",44,fuentes.titulo); c.fillText(datos.pie[0],W/2,pieY+10);
  c.fillStyle=P.suave; c.font=F(400,34,fuentes.texto);
  datos.pie.slice(1).forEach((t,i)=>c.fillText(t,W/2,pieY+70+i*50));
}
function rr(c,x,y,w,h,r){ c.beginPath(); c.moveTo(x+r,y); c.arcTo(x+w,y,x+w,y+h,r); c.arcTo(x+w,y+h,x,y+h,r); c.arcTo(x,y+h,x,y,r); c.arcTo(x,y,x+w,y,r); c.closePath(); }
if(typeof module!=="undefined") module.exports={ dibujarHistoria };
