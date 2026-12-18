(() => {
 const $=id=>document.getElementById(id);
 if(sessionStorage.getItem('is_partner')==='true'){location.replace('partner_jobs.html');return;}
 if(sessionStorage.getItem('isLoggedIn')!=='true'){location.replace('index.html');return;}
 const play=sessionStorage.getItem('rz_login_intro')==='1';sessionStorage.removeItem('rz_login_intro');
 const intro=$('home-intro');let introDone;
 const finished=new Promise(resolve=>{introDone=resolve;});
 function finish(){intro.hidden=true;introDone();}
 if(play&&!matchMedia('(prefers-reduced-motion: reduce)').matches){intro.hidden=false;setTimeout(()=>{intro.classList.add('finish');setTimeout(finish,150);},1200);}else finish();
 $('home-skip').onclick=finish;$('home-logout').onclick=()=>{sessionStorage.clear();location.replace('index.html');};
 function link(item,setting=false){const a=document.createElement('a');a.href=item.href;a.className=setting?'home-setting':'home-menu';if(!setting){const icon=document.createElement('span');icon.className='home-icon';icon.textContent=item.icon;icon.setAttribute('aria-hidden','true');a.append(icon);}const title=document.createElement('strong');title.textContent=item.title;a.append(title);if(item.description){const small=document.createElement('small');small.textContent=item.description;a.append(small);}if(item.id==='index')a.addEventListener('click',()=>sessionStorage.removeItem('edit_job_id'));return a;}
 async function load(){try{
  $('home-retry').hidden=true;$('home-status').textContent='กำลังโหลดเมนู…';
  const data=await StaffSession.request('/api/staff-home');
  $('home-name').textContent=data.employee.name;$('home-role').textContent=data.employee.role+' · '+data.employee.branch;
  $('home-menus').replaceChildren(...data.main.map(item=>link(item)));$('home-settings').replaceChildren(...data.settings.map(item=>link(item,true)));$('home-settings-wrap').hidden=!data.settings.length;$('home-status').textContent=data.main.length?'':'ยังไม่มีเมนูที่ได้รับสิทธิ์ กรุณาติดต่อผู้ดูแล';
  const job=new URLSearchParams(location.search).get('job_id');if(/^[1-9]\d*$/.test(job||'')){await finished;sessionStorage.setItem('edit_job_id',job);location.replace('index.html?job_id='+encodeURIComponent(job));}
 }catch(error){$('home-status').textContent=error.message;$('home-retry').hidden=false;}}
 $('home-retry').onclick=async()=>{try{if(!sessionStorage.getItem('employee_session'))await StaffSession.signIn();await load();}catch(error){$('home-status').textContent=error.message;}};load();
})();
