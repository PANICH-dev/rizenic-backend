(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BranchIdentity=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 function key(value){const name=String(value||'').trim().toLowerCase();if(/navamin|nawamin|นวมินทร์|สำนักงานใหญ่/.test(name))return 'navamin';if(/rangsit|รังสิต/.test(name))return 'rangsit';return name;}
 function same(a,b){const first=key(a),second=key(b);return !!first&&!!second&&first===second;}
 return {key,same};
});
