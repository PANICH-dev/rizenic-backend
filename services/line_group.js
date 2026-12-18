const https=require('https');
function resolveGroup(branch){
 branch=String(branch||'');if(['navamin','nawamin'].includes(branch.toLowerCase()))branch='Nawamin';if(branch.toLowerCase()==='rangsit')branch='Rangsit';
    let targetToken = "", targetGroup = "";
    if (branch === 'Rangsit' || branch === 'สาขารังสิต') {
        targetToken = "uWGDH1BPHvILvBn7Hyeimv20W8ITfbUpGV2jfy1ujMUjvFxceSEtpM50S9vAcJmy05ybn6g/wHspfuTbfUuAI5UCB2RkifntfIeOT9EOo09FfQel63guAJgMs8zhAbbP0dq8fMENKirsWXoFzYMaXgdB04t89/1O/w1cDnyilFU=";
        targetGroup = "C762221d8214dd72b5469f74879c19bec";
    } else if (branch === 'Nawamin' || branch === 'Navamin' || branch === 'สาขานวมินทร์') {
        targetToken = "5+CtgK2jCINRJW0Ddz/18TrLbE1hq68iVdOyZTvgwYeQWA2okMHoFfPYUK4MlKMf1Y+JqSn4Bodqk7i0DThvO+DTOmwzsyiNxwGqTctqo/QJBlbdYsb97BF981TiVnNO6ufvV6767mS0qkzJWGKgegdB04t89/1O/w1cDnyilFU=";
        targetGroup = "C61a43306f4630b569fe423165db923f8";
    } else { throw Object.assign(Error('ไม่พบสาขาปลายทาง'),{status:400}); }

 return {token:targetToken,group:targetGroup};
}
function pushGroup(branch,messages,retryKey){
 const {token,group}=resolveGroup(branch),body=JSON.stringify({to:group,messages});
 return new Promise((resolve,reject)=>{
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+token,'Content-Length':Buffer.byteLength(body)};if(retryKey)headers['X-Line-Retry-Key']=retryKey;
  const request=https.request({hostname:'api.line.me',path:'/v2/bot/message/push',method:'POST',headers},response=>{
   response.resume();response.on('end',()=>{
    const accepted=response.headers?.['x-line-accepted-request-id'];
    if(response.statusCode===200||(response.statusCode===409&&accepted))resolve({requestId:accepted||response.headers?.['x-line-request-id']||null});
    else reject(Object.assign(Error('LINE ส่งไม่สำเร็จ ('+response.statusCode+')'),{status:502}));
   });
  });request.setTimeout(8000,()=>request.destroy(Error('LINE ตอบกลับช้า กรุณาลองใหม่')));request.on('error',()=>reject(Object.assign(Error('เชื่อมต่อ LINE ไม่สำเร็จ กรุณาลองใหม่'),{status:502})));request.end(body);
 });
}
module.exports={resolveGroup,pushGroup};
