// ==========================================
// ⚙️ RIZENIC - Parts Core System (parts_core.js)
// ==========================================

const API_BASE_URL = window.location.origin;
let allReports = []; 
let allPartOrders = [];
let allMasterPartsCache = []; 
let userRole = '';
let userBranch = '';

let currentFilterCol = -1;
let activeFilters = {};

// ================== ระบบ Toast & Helpers ==================
function showToast(msg, type='success') {
    const toast = document.getElementById('toastMsg');
    const content = document.getElementById('toastContent');
    if (!toast || !content) return;
    
    if (type === 'error') {
        toast.className = 'fixed bottom-5 right-5 bg-red-600 text-white font-bold px-6 py-3 rounded-xl shadow-2xl transform transition-all duration-300 z-[200] flex items-center gap-2 border border-red-500';
        content.innerHTML = `<i class="fa-solid fa-circle-xmark text-xl"></i> ${msg}`;
    } else if (type === 'info') {
        toast.className = 'fixed bottom-5 right-5 bg-blue-600 text-white font-bold px-6 py-3 rounded-xl shadow-2xl transform transition-all duration-300 z-[200] flex items-center gap-2 border border-blue-500';
        content.innerHTML = `<i class="fa-solid fa-circle-info text-xl text-amber-400"></i> ${msg}`;
    } else {
        toast.className = 'fixed bottom-5 right-5 bg-emerald-600 text-white font-bold px-6 py-3 rounded-xl shadow-2xl transform transition-all duration-300 z-[200] flex items-center gap-2 border border-emerald-500';
        content.innerHTML = `<i class="fa-solid fa-circle-check text-xl text-amber-400"></i> ${msg}`;
    }
    toast.classList.remove('translate-y-20', 'opacity-0');
    setTimeout(() => { toast.classList.add('translate-y-20', 'opacity-0'); }, 2500);
}

function getCellValue(cell) {
    if(!cell) return '';
    const input = cell.querySelector('input, select');
    if (input) {
        if(input.tagName === 'SELECT') return input.options[input.selectedIndex].text.trim();
        if(input.type === 'checkbox') return input.checked ? '1' : '0';
        return input.value.trim();
    }
    return cell.innerText.trim();
}

// ================== ระบบ Login & Initial Load ==================
document.addEventListener('DOMContentLoaded', () => {
    if(sessionStorage.getItem('isLoggedIn') !== 'true') {
        document.getElementById('login-screen').classList.remove('hidden');
        document.getElementById('main-app').classList.add('hidden');
        return;
    }
    enterApp();
});

function enterApp() {
    const allowedPages = (sessionStorage.getItem('accessible_pages') || '').split(',');
    if (!allowedPages.includes('parts')) { 
        alert('⛔ คุณไม่มีสิทธิ์เข้าถึงหน้าแผนกอะไหล่ครับ!');
        window.location.href = allowedPages.length > 0 ? allowedPages[0] + '.html' : 'index.html';
        return; 
    }

    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('main-app').classList.remove('hidden');
    document.getElementById('main-app').classList.add('flex');
    
    userRole = sessionStorage.getItem('emp_role') || '';
    userBranch = sessionStorage.getItem('emp_branch') || 'สำนักงานใหญ่';

    document.getElementById('display_emp_name').innerText = sessionStorage.getItem('emp_name') || 'Parts Admin';
    document.getElementById('display_branch').innerText = userBranch;

    setupPartsBranchFilter();
    loadAllData();
}

function logout() { sessionStorage.clear(); window.location.href = 'index.html'; }

function switchTab(tabId) {
    document.querySelectorAll('.parts-tab-content').forEach(el => el.classList.remove('active'));
    document.getElementById(tabId).classList.add('active');
    
    document.querySelectorAll('.overflow-x-auto button').forEach(btn => {
        btn.classList.remove('border-[#00320D]', 'text-[#00320D]', 'bg-green-50/80', 'bg-slate-200');
        btn.classList.add('border-transparent', 'text-slate-500');
    });
    
    const activeBtn = document.getElementById('btn-' + tabId);
    if (activeBtn) {
        activeBtn.classList.remove('border-transparent', 'text-slate-500');
        activeBtn.classList.add('border-[#00320D]', 'text-[#00320D]');
        
        if(tabId === 'tab-alert') activeBtn.classList.add('bg-green-50/80');
        if(tabId === 'tab-master') activeBtn.classList.add('bg-slate-200');
    }

    if(tabId==='tab-master')ensureMaster().then(renderMasterTable).catch(error=>showToast(error.message,'error'));
    clearAllFilters();
}


const partsPages={alert:{page:1,size:50,query:''},master:{page:1,size:50,query:''}};
let partsByJob=new Map(),partsById=new Map(),reportsById=new Map(),workspacePending=null,masterPending=null,masterLoaded=false,loadedPartsJobs=new Set(),workspaceGeneration=0;
const pageOrdersPending=new Map();
const partsEscape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function indexParts(){partsByJob=PartReadiness.index(allPartOrders);partsById=new Map(allPartOrders.map(p=>[String(p.order_id),p]));reportsById=new Map(allReports.map(j=>[String(j.id),j]));}
async function partsRequest(url){const response=await fetch(url,{cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.error||'โหลดข้อมูลไม่สำเร็จ');return data;}
async function ensureMaster(force=false){
 if(masterPending)return masterPending;if(masterLoaded&&!force)return;
 masterPending=(async()=>{const data=await partsRequest(API_BASE_URL+'/api/parts?branch='+encodeURIComponent(userBranch));if(!Array.isArray(data))throw Error('ข้อมูลมาสเตอร์ไม่ถูกต้อง');allMasterPartsCache=data;masterLoaded=true;})();
 try{await masterPending;}finally{masterPending=null;}
}

let selectedPartsBranch='all';
function canSelectPartsBranch(){return /(^|[^a-z])(ba|manager|admin)([^a-z]|$)/i.test(userRole)||String(userRole).includes('แอดมิน');}
function partsBranch(){return canSelectPartsBranch()?selectedPartsBranch:userBranch;}
function setupPartsBranchFilter(){
 const group=document.getElementById('parts-branch-filter-group'),select=document.getElementById('parts-branch-filter');
 if(group)group.hidden=!canSelectPartsBranch();
 if(select){select.disabled=!canSelectPartsBranch();select.value=partsBranch();}
}
async function changePartsBranch(value){
 const select=document.getElementById('parts-branch-filter');
 if(!canSelectPartsBranch()||!['all','Nawamin','Rangsit'].includes(value)||workspacePending){if(select)select.value=partsBranch();return;}
 if(selectedPartsBranch===value)return;
 selectedPartsBranch=value;workspaceGeneration++;activeFilters={};modalPartFilters={};partsPages.alert.page=1;
 allReports=[];allPartOrders=[];loadedPartsJobs=new Set();indexParts();
 if(typeof closeAlertModal==='function')closeAlertModal();
 await renderSAAlerts();
 const pagination=document.getElementById('parts-alert-pagination');if(pagination)pagination.replaceChildren();
 await loadAllData();
}
async function ensurePageOrders(ids){
 const missing=ids.map(String).filter(id=>!loadedPartsJobs.has(id));if(!missing.length)return;
 const generation=workspaceGeneration,key=generation+':'+missing.sort().join(',');if(pageOrdersPending.has(key))return pageOrdersPending.get(key);
 const task=(async()=>{const data=await partsRequest(API_BASE_URL+'/api/parts-workspace/orders?branch='+encodeURIComponent(partsBranch())+'&ids='+encodeURIComponent(missing.join(',')));if(generation!==workspaceGeneration)return;
  if(!Array.isArray(data.orders))throw Error('ข้อมูลรายละเอียดอะไหล่ไม่ถูกต้อง');const returned=new Map(data.orders.map(p=>[String(p.order_id),p]));const requested=new Set(missing);allPartOrders=allPartOrders.filter(p=>!requested.has(String(p.job_id||p.report_id)));allPartOrders.push(...returned.values());missing.forEach(id=>loadedPartsJobs.add(id));indexParts();})();pageOrdersPending.set(key,task);try{await task;}finally{pageOrdersPending.delete(key);}
}
async function loadAllData(){
 if(workspacePending)return workspacePending;
 const status=document.getElementById('parts-load-status');if(status)status.textContent='กำลังโหลด…';
 const branchSelect=document.getElementById('parts-branch-filter');if(branchSelect)branchSelect.disabled=true;
 workspacePending=(async()=>{
  try{
   const data=await partsRequest(API_BASE_URL+'/api/parts-workspace?branch='+encodeURIComponent(partsBranch()));
   if(!Array.isArray(data.jobs)||!Array.isArray(data.orders))throw Error('รูปแบบข้อมูลอะไหล่ไม่ถูกต้อง');
   allReports=data.jobs;allPartOrders=data.orders;workspaceGeneration++;loadedPartsJobs=new Set((data.loaded_job_ids||data.jobs.map(j=>j.id)).map(String));indexParts();await renderSAAlerts();
   if(document.getElementById('tab-master')?.classList.contains('active')){await ensureMaster(true);renderMasterTable();}
   if(status)status.textContent='อัปเดต '+new Date().toLocaleTimeString('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'});
   return true;
  }catch(error){if(status)status.textContent=allReports.length?'โหลดไม่สำเร็จ — แสดงข้อมูลครั้งก่อน':'โหลดไม่สำเร็จ กรุณากดรีเฟรชข้อมูล';showToast(error.message,'error');return false;}
 })();try{return await workspacePending;}finally{workspacePending=null;if(branchSelect)branchSelect.disabled=!canSelectPartsBranch();}
}
function alertColumn(job,col){const parts=partsByJob.get(String(job.id))||[];return [job.car_plate,job.arrived_date||job.contact_date,job.car_model,job.vin_no,job.customer_name,job.qt_no||parts[0]?.qt_no,job.so_no||parts[0]?.so_no][col]||'';}
function pagePartsRows(kind,rows){
 const state=partsPages[kind],query=state.query.toLowerCase();
 let filtered=rows;
 if(kind==='alert')filtered=filtered.filter(j=>{
  if(!Object.entries(activeFilters).every(([col,values])=>values.includes(String(alertColumn(j,Number(col))))))return false;
  if(!query)return true;
  const parts=partsByJob.get(String(j.id))||[];return [j.id,j.car_plate,j.car_model,j.vin_no,j.customer_name,j.sa_owner,j.qt_no,j.so_no,j.parts_search,...parts.map(p=>[p.part_no,p.part_name,p.epc_no,p.order_status].join(' '))].join(' ').toLowerCase().includes(query);
 });else if(query)filtered=filtered.filter(p=>[p.part_no,p.part_name,p.part_main_no,p.car_model,p.part_category,p.location].join(' ').toLowerCase().includes(query));
 const pages=Math.max(1,Math.ceil(filtered.length/state.size));state.page=Math.min(state.page,pages);
 const bar=document.getElementById('parts-'+kind+'-pagination');if(bar){bar.replaceChildren();const info=document.createElement('span');info.textContent='ทั้งหมด '+filtered.length+' รายการ • หน้า '+state.page+'/'+pages;bar.append(info);for(const [label,delta]of [['ก่อนหน้า',-1],['ถัดไป',1]]){const button=document.createElement('button');button.type='button';button.textContent=label;button.className='border rounded px-3 py-1 bg-white';button.disabled=delta<0?state.page<=1:state.page>=pages;button.onclick=()=>{state.page+=delta;kind==='alert'?renderSAAlerts():renderMasterTable();};bar.append(button);}}
 return filtered.slice((state.page-1)*state.size,state.page*state.size);
}
let modalPartFilters={};
let partsSearchTimer;
function filterTableByText(tbodyId,txt){const kind=tbodyId==='sa_alerts_body'?'alert':'master';partsPages[kind].query=String(txt||'');partsPages[kind].page=1;clearTimeout(partsSearchTimer);partsSearchTimer=setTimeout(()=>kind==='alert'?renderSAAlerts():renderMasterTable(),120);}
function clearAllFilters(){activeFilters={};partsPages.alert.page=1;renderSAAlerts();}

function clearSpecificExcelFilter(){modalPartFilters={};document.querySelectorAll('#sa_modal_table tbody tr').forEach(row=>row.style.display='');}
function openExcelFilter(event,col,title,table){
 event.stopPropagation();const modal=table==='sa_modal_table',rows=modal?[...document.querySelectorAll('#sa_modal_table tbody tr')]:allReports;
 const valueOf=(row,key)=>modal?getCellValue(row.cells[key]):String(alertColumn(row,key));const selectedFilters=modal?modalPartFilters:activeFilters;
 const dialog=document.createElement('dialog');dialog.style.cssText='max-width:400px;width:calc(100% - 32px);padding:20px;border-radius:12px';const form=document.createElement('form');dialog.append(form);const heading=document.createElement('h3');heading.textContent='กรอง '+title;form.append(heading);
 const options=[...new Set(rows.map(row=>valueOf(row,col)))].sort((a,b)=>a.localeCompare(b,'th'));const list=document.createElement('div');list.style.cssText='max-height:300px;overflow:auto';form.append(list);
 for(const value of options){const label=document.createElement('label');label.style.display='block';const box=document.createElement('input');box.type='checkbox';box.value=value;box.checked=!selectedFilters[col]||selectedFilters[col].includes(value);label.append(box,document.createTextNode(' '+(/^\d{4}-\d{2}-\d{2}$/.test(value)?AppDates.date(value):value||'(ว่าง)')));list.append(label);}
 for(const [text,action]of [['ทั้งหมด','all'],['ล้าง','none']]){const button=document.createElement('button');button.type='button';button.textContent=text;button.onclick=()=>list.querySelectorAll('input').forEach(i=>i.checked=action==='all');form.append(button);}
 const ok=document.createElement('button');ok.type='submit';ok.textContent='ใช้ตัวกรอง';form.append(ok);form.onsubmit=e=>{e.preventDefault();const selected=[...list.querySelectorAll('input:checked')].map(i=>i.value);if(selected.length===options.length)delete selectedFilters[col];else selectedFilters[col]=selected;
 if(modal)rows.forEach(row=>row.style.display=Object.entries(selectedFilters).every(([key,values])=>values.includes(valueOf(row,Number(key))))?'':'none');else{partsPages.alert.page=1;renderSAAlerts();}dialog.close();};dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
}

async function handleLogin(event){event.preventDefault();try{
 const response=await fetch(API_BASE_URL+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:document.getElementById('login_user').value,password:document.getElementById('login_pass').value})});const data=await response.json();if(!response.ok||!data.success)throw Error(data.error||'เข้าสู่ระบบไม่สำเร็จ');
 sessionStorage.setItem('isLoggedIn','true');for(const [key,value] of Object.entries({emp_name:data.employee.employee_name,emp_role:data.employee.employee_role,emp_branch:data.employee.branch_name||'สำนักงานใหญ่',accessible_pages:data.employee.accessible_pages||'',employee_id:data.employee.employee_id,employee_session:data.employee_session||''}))sessionStorage.setItem(key,String(value));location.reload();
 }catch(error){alert(error.message);}}
