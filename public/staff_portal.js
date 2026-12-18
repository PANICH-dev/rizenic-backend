(() => {
 window.StaffPortal={afterLogin(){sessionStorage.setItem('rz_login_intro','1');const job=new URLSearchParams(location.search).get('job_id');location.href='home.html'+(/^[1-9]\d*$/.test(job||'')?'?job_id='+encodeURIComponent(job):'');}};
 const job=new URLSearchParams(location.search).get('job_id');if(sessionStorage.getItem('isLoggedIn')==='true'&&/^[1-9]\d*$/.test(job||''))sessionStorage.setItem('edit_job_id',job);
 function nav(){if(sessionStorage.getItem('isLoggedIn')!=='true'||sessionStorage.getItem('is_partner')==='true')return;const parent=document.querySelector('header nav')||document.querySelector('header');if(!parent||parent.querySelector('[data-home-menu]'))return;const a=document.createElement('a');a.href='home.html';a.dataset.homeMenu='true';a.textContent='⌂ เมนูหลัก';a.style.cssText='display:inline-flex;align-items:center;white-space:nowrap;font:inherit;font-size:12px;font-weight:600;text-decoration:none;padding:7px 10px;border:1px solid currentColor;border-radius:8px;margin:4px';parent.prepend(a);}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',nav);else nav();
})();
