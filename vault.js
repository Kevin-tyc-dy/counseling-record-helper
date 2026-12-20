(function(root){
  "use strict";
  var ITERATIONS=310000;
  function cryptoApi(){
    if(!root.crypto||!root.crypto.subtle||!root.crypto.getRandomValues)
      throw new Error("此環境不支援安全的 Web Crypto，加密資料無法使用");
    return root.crypto;
  }
  function b64(bytes){
    var s="";bytes.forEach(function(b){s+=String.fromCharCode(b);});return btoa(s);
  }
  function unb64(value){
    var s=atob(value),bytes=new Uint8Array(s.length);
    for(var i=0;i<s.length;i++)bytes[i]=s.charCodeAt(i);
    return bytes;
  }
  function random(length){return cryptoApi().getRandomValues(new Uint8Array(length));}
  async function derive(password,salt){
    if(typeof password!=="string"||password.length<8)throw new Error("資料保護密碼至少需要 8 個字元");
    var subtle=cryptoApi().subtle;
    var source=await subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveKey"]);
    return subtle.deriveKey({name:"PBKDF2",salt:salt,iterations:ITERATIONS,hash:"SHA-256"},
      source,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  }
  async function seal(value,key,salt){
    var iv=random(12);
    var plain=new TextEncoder().encode(JSON.stringify(value));
    var cipher=await cryptoApi().subtle.encrypt({name:"AES-GCM",iv:iv},key,plain);
    return {version:1,kdf:"PBKDF2-SHA-256",iterations:ITERATIONS,algorithm:"AES-256-GCM",
      salt:b64(salt),iv:b64(iv),ciphertext:b64(new Uint8Array(cipher))};
  }
  async function open(envelope,key){
    if(!envelope||envelope.version!==1||envelope.kdf!=="PBKDF2-SHA-256"||
       envelope.algorithm!=="AES-256-GCM"||envelope.iterations!==ITERATIONS)
      throw new Error("加密資料格式不支援或已損毀");
    try{
      var plain=await cryptoApi().subtle.decrypt({name:"AES-GCM",iv:unb64(envelope.iv)},
        key,unb64(envelope.ciphertext));
      return JSON.parse(new TextDecoder().decode(plain));
    }catch(e){throw new Error("密碼錯誤或加密資料損毀");}
  }
  function saltOf(envelope){return unb64(envelope.salt);}
  root.CounselVault={derive:derive,seal:seal,open:open,saltOf:saltOf,random:random};
  if(typeof module!=="undefined"&&module.exports)module.exports=root.CounselVault;
})(globalThis);
