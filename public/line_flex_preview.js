(() => {
 const spacing={none:'0',xs:'4px',sm:'8px',md:'12px',lg:'20px',xl:'24px',xxl:'32px'};
 const sizes={xxs:'11px',xs:'12px',sm:'14px',md:'16px',lg:'18px',xl:'22px',xxl:'26px'};
 const color=value=>/^#[a-f\d]{6}$/i.test(value||'')?value:'';
 function component(part){
  const el=document.createElement(part.type==='separator'?'hr':'div');
  el.style.minWidth='0';
  if(part.type==='text'){
   el.textContent=part.text;el.style.fontSize=sizes[part.size]||'14px';el.style.fontWeight=part.weight==='bold'?'700':'400';el.style.color=color(part.color);el.style.textAlign=['start','end','center'].includes(part.align)?part.align:'start';el.style.whiteSpace='pre-wrap';el.style.overflowWrap='anywhere';el.style.lineHeight='1.55';
  }else if(part.type==='separator')el.style.cssText='border:0;border-top:1px solid '+(color(part.color)||'#E1EAE3');
  else{el.style.display='flex';el.style.flexDirection=part.layout==='vertical'?'column':'row';el.style.gap=spacing[part.spacing]||'0';for(const child of part.contents||[])el.append(component(child));}
  if(Number.isFinite(part.flex))el.style.flex=part.flex+' 1 0%';
  el.style.backgroundColor=color(part.backgroundColor);el.style.marginTop=spacing[part.margin]||'0';
  if(/^\d+px$/.test(part.paddingAll||''))el.style.padding=part.paddingAll;
  if(/^\d+px$/.test(part.cornerRadius||''))el.style.borderRadius=part.cornerRadius;
  return el;
 }
 function render(container,messages){
  container.replaceChildren();
  for(const [index,message]of messages.entries()){
   const section=document.createElement('section'),title=document.createElement('h4'),track=document.createElement('div');
   title.textContent=message.altText;title.style.cssText='font-size:14px;font-weight:700;margin:16px 0 10px;color:#173522';
   track.style.cssText='display:flex;align-items:flex-start;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding:4px 4px 16px;max-width:100%';track.setAttribute('aria-label',index===0?'การ์ดภาพรวมสาขา':'การ์ดภาพรวมทีมและรายบุคคล');
   const cards=message.contents.type==='carousel'?message.contents.contents:[message.contents];
   for(const card of cards){const item=document.createElement('article');item.style.cssText='flex:0 0 min(320px,90%);min-width:0;scroll-snap-align:start;background:#fff;border:1px solid #e1eae3;border-radius:18px;overflow:hidden;font-family:Prompt,Tahoma,sans-serif';for(const key of ['header','body','footer'])if(card[key])item.append(component(card[key]));track.append(item);}
   section.append(title,track);container.append(section);
  }
 }
 window.LineFlexPreview={render};
})();
