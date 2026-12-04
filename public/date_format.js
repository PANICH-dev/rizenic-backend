(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{root.AppDates=api;api.install();}})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const valid=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day;
 function iso(value){if(value==null||value==='')return '';if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return valid(value)?value:'';const d=new Date(value);if(!Number.isFinite(d.getTime()))return '';return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit',calendar:'gregory'}).format(d);}
 function date(value,empty='—'){const day=iso(value);return day?day.split('-').reverse().join('/'):empty;}
 function dateTime(value,empty='—'){const day=iso(value);return day?date(day)+' '+new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value)):empty;}
 function parse(text){if(!text)return '';const match=String(text).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!match)return null;const day=match[3]+'-'+match[2]+'-'+match[1];return valid(day)?day:null;}
 let installed=false;
 function install(){
  if(installed)return;
  if(typeof document==='undefined')return;installed=true;
  const css=document.createElement('link');css.rel='stylesheet';css.href='/date_format.css?v=20261204.2';document.head.append(css);
  const controls=new WeakMap(),valueProperty=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
  function attach(input){
   if(input.type!=='date'||controls.has(input)||input.dataset.nativeDate==='true')return;
   const wrapper=document.createElement('span');wrapper.className='app-date-control';
   const text=document.createElement('input');text.type='text';text.className='app-date-text';const appearance=getComputedStyle(input);for(const key of ['padding','border','borderRadius','backgroundColor','color','fontSize','fontWeight','fontFamily','textAlign','height'])text.style[key]=appearance[key];text.placeholder='dd/mm/yyyy';text.inputMode='numeric';text.maxLength=10;text.autocomplete='off';text.setAttribute('aria-label',(input.getAttribute('aria-label')||input.labels?.[0]?.textContent.trim()||'วันที่')+' (dd/mm/yyyy)');text.dataset.dateDisplay='true';
   const picker=document.createElement('button');picker.type='button';picker.className='app-date-picker';picker.textContent='📅';picker.setAttribute('aria-label','เลือกวันที่จากปฏิทิน');
   input.before(wrapper);wrapper.append(input,text,picker);input.classList.add('app-date-native');input.tabIndex=-1;
   let lastCommitted=input.value;
   const sync=()=>{lastCommitted=input.value;text.value=date(input.value,'');text.disabled=input.disabled;text.readOnly=input.readOnly;text.required=input.required;picker.disabled=input.disabled||input.readOnly;input.setCustomValidity('');text.setCustomValidity('');};
   controls.set(input,{text,sync});Object.defineProperty(input,'value',{configurable:true,get(){return valueProperty.get.call(this);},set(value){valueProperty.set.call(this,value);sync();}});
   const validate=()=>{const parsed=parse(text.value);let error='';if(parsed===null)error='กรอกวันที่ dd/mm/yyyy ให้ถูกต้อง เช่น 04/12/2026';else if(parsed&&((input.min&&parsed<input.min)||(input.max&&parsed>input.max)))error='วันที่อยู่นอกช่วงที่กำหนด';input.setCustomValidity(error);text.setCustomValidity(error);return error?null:parsed;};
   const commit=()=>{const parsed=validate();if(parsed===null)return false;if(lastCommitted!==parsed){lastCommitted=parsed;valueProperty.set.call(input,parsed);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}sync();return true;};
   text.addEventListener('input',event=>{if(!String(event.inputType||'').startsWith('delete')&&text.selectionStart===text.value.length&&/^[0-9/]*$/.test(text.value)){const digits=text.value.replace(/\D/g,'').slice(0,8);text.value=digits.slice(0,2)+(digits.length>2?'/'+digits.slice(2,4):'')+(digits.length>4?'/'+digits.slice(4):'');}const parsed=validate();if(parsed!==null)valueProperty.set.call(input,parsed);});text.addEventListener('change',commit);text.addEventListener('click',event=>event.stopPropagation());input.addEventListener('change',sync);input.addEventListener('input',sync);input.addEventListener('invalid',event=>{event.preventDefault();text.focus();text.reportValidity();});
   picker.onclick=event=>{event.stopPropagation();try{input.showPicker();}catch{text.focus();}};
   controls.get(input).commit=commit;
   sync();
  }
  const scan=node=>{if(node.nodeType!==1)return;if(node.matches('input[type=date]'))attach(node);node.querySelectorAll('input[type=date]').forEach(attach);};
  const start=()=>{document.addEventListener('submit',event=>{for(const input of event.target.querySelectorAll('input[type=date]')){const control=controls.get(input);if(control&&!control.commit()){event.preventDefault();event.stopImmediatePropagation();control.text.reportValidity();return;}}},true);scan(document.body);new MutationObserver(records=>{for(const record of records){if(record.type==='attributes'){const control=controls.get(record.target);if(control)control.sync();else if(record.target.matches('input[type=date]'))attach(record.target);}else record.addedNodes.forEach(scan);}}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['value','min','max','disabled','readonly','required','type']});document.addEventListener('reset',event=>setTimeout(()=>event.target.querySelectorAll('input[type=date]').forEach(i=>controls.get(i)?.sync()),0));};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
 }
 return {date,dateTime,iso,parse,valid,install};
});
