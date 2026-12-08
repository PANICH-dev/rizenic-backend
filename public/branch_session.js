// Bring existing staff sessions onto the canonical branch name after the data migration.
(()=>{try{for(const key of ['emp_branch','branch_name']){const value=sessionStorage.getItem(key);if(value&&value.trim().toLowerCase()==='navamin')sessionStorage.setItem(key,'Nawamin');}}catch{}})();
