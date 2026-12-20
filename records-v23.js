(function(){
  "use strict";
  const FIELDS=["editorRecordDate","editorSeat","editorName","editorTitle","editorBody","editorStrategy","editorAdditional","editorOriginal","editorRegistered"];
  let editing=null,editorSnapshot="",pendingImport=null,fileBusy=false;
  const val=id=>$(id).value;
  function note(kind,message){setAlert($("recordsAlert"),kind,message);}
  function clearPassword(){
    $("filePassword").value="";$("filePasswordConfirm").value="";
    $("filePassword").type="password";$("filePasswordConfirm").type="password";
    $("toggleFilePasswordBtn").textContent="顯示";
  }
  window.v23ClearPassword=clearPassword;
  function clearImport(){
    pendingImport=null;
    if($("importRecordsDialog").open)$("importRecordsDialog").close();
    $("encryptedCsvFile").value="";
    ["importRecordsSummary","importConflictChoices","importRecordsAlert"].forEach(id=>$(id).textContent="");
  }
  window.v23LockCleanup=function(){
    clearImport();
    closeEditor(true);clearPassword();
  };
  function editorValues(){
    return JSON.stringify(FIELDS.map(id=>$(id).type==="checkbox"?$(id).checked:val(id)));
  }
  function dirty(){return !!editing&&editorValues()!==editorSnapshot;}
  function canLeave(){return !dirty()||window.confirm("目前有尚未儲存的紀錄修改，確定離開並放棄修改？");}
  function closeEditor(force){
    if(!editing)return true;
    if(!force&&!canLeave())return false;
    editing=null;editorSnapshot="";
    FIELDS.forEach(id=>{if($(id).type==="checkbox")$(id).checked=false;else $(id).value="";});
    $("editorMeta").textContent="";
    setAlert($("editorAlert"),"","");
    $("recordEditor").hidden=true;$("recordsSection").hidden=false;
    window.scrollTo(0,0);
    return true;
  }
  window.v23EditorDirty=dirty;
  window.v23CanLeaveEditor=canLeave;
  window.v23CloseEditor=closeEditor;
  window.openRecordEditor=function(record){
    if(!vaultKey||!record||recordMutationBusy)return;
    if(!closeEditor(false))return;
    clearPassword();
    editing=record;
    const sections=(record.record!=null||record.strategy!=null||record.additionalInfo!=null)?
      {record:record.record||"",strategy:record.strategy||"",additionalInfo:record.additionalInfo||""}:
      parseRecordSections(record.result||"");
    $("editorRecordDate").value=record.recordDate||todayStr(new Date(record.ts));
    $("editorSeat").value=record.seat||"";
    $("editorName").value=record.name||"";
    $("editorTitle").value=record.title||"";
    $("editorBody").value=sections.record;
    $("editorStrategy").value=sections.strategy;
    $("editorAdditional").value=sections.additionalInfo;
    $("editorOriginal").value=record.original||"";
    $("editorRegistered").checked=record.registered===true;
    $("editorMeta").textContent="系統建立時間："+formatDateTime(record.ts)+
      (record.originalInitial?" · 原始輸入初始版本："+record.originalInitial:"");
    setAlert($("editorAlert"),"","");
    editorSnapshot=editorValues();
    $("recordsSection").hidden=true;$("recordEditor").hidden=false;
    window.scrollTo(0,0);
  };
  $("cancelRecordEditBtn").addEventListener("click",()=>closeEditor(false));
  $("saveRecordEditBtn").addEventListener("click",async function(){
    if(!editing||recordMutationBusy)return;
    const index=records.findIndex(r=>r===editing||(editing.id&&r.id===editing.id));
    if(index<0){setAlert($("editorAlert"),"bad","原紀錄已不存在，請返回列表重試。");return;}
    const old=records[index],seat=Number(val("editorSeat")),name=val("editorName").trim();
    const title=val("editorTitle").trim(),body=val("editorBody").trim();
    const date=val("editorRecordDate"),parsedDate=new Date(date+"T12:00:00Z");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(parsedDate.getTime())||
       parsedDate.toISOString().slice(0,10)!==date||!Number.isInteger(seat)||
       seat<1||seat>999||!name||!title||!body){
      setAlert($("editorAlert"),"warn","請確認日期、座號、姓名、標題與正文均已填妥。");return;
    }
    if((seat!==Number(old.seat)||name!==old.name)&&
       !window.confirm("學生座號或姓名已變更。請確認這筆紀錄應歸屬於新的學生身分。"))return;
    const next=Object.assign({},old,{
      id:old.id||localRecordId(),recordDate:val("editorRecordDate"),seat,name,title,
      record:body,result:body,strategy:val("editorStrategy"),additionalInfo:val("editorAdditional"),
      original:val("editorOriginal"),updatedAt:Date.now(),registered:$("editorRegistered").checked,
      registeredAt:$("editorRegistered").checked?(old.registeredAt||Date.now()):null
    });
    if(next.original!==old.original&&old.originalInitial==null)next.originalInitial=old.original||"";
    const formalChanged=["recordDate","seat","name","title","record","strategy","additionalInfo","original"].
      some(key=>String(next[key]||"")!==String(old[key]||""));
    recordMutationBusy=true;this.disabled=true;
    try{
      const copy=records.slice();copy[index]=next;
      if(!await persistRecords(copy)){
        setAlert($("editorAlert"),"bad","修改儲存失敗，編輯內容仍保留在畫面上。");return;
      }
      records=copy;detachChangedResult(old.id);closeEditor(true);
      renderRecords();window.scrollTo(0,0);
      note(old.registered===true&&formalChanged?"warn":"ok",
        old.registered===true&&formalChanged?"已儲存修改；請確認校務系統是否也需同步修正。":"已儲存紀錄修改。");
    }finally{recordMutationBusy=false;this.disabled=false;}
  });
  document.querySelector("nav.tabbar").addEventListener("click",function(event){
    const tab=event.target.closest("[data-tab]");
    if(!tab)return;
    if((editing&&recordMutationBusy)||(editing&&!canLeave())){
      event.preventDefault();event.stopImmediatePropagation();return;
    }
    if(editing)closeEditor(true);
    if(tab.dataset.tab!=="records")clearPassword();
  },true);
  window.addEventListener("beforeunload",function(event){
    if(dirty()){event.preventDefault();event.returnValue="";}
  });
  $("toggleFilePasswordBtn").addEventListener("click",function(){
    const show=$("filePassword").type==="password";
    $("filePassword").type=show?"text":"password";
    $("filePasswordConfirm").type=show?"text":"password";
    this.textContent=show?"隱藏":"顯示";
  });
  $("generateFilePasswordBtn").addEventListener("click",function(){
    const groups=["ABCDEFGHJKLMNPQRSTUVWXYZ","abcdefghijkmnopqrstuvwxyz","23456789","!@#$%*?"];
    const alphabet=groups.join("");
    function pick(chars){
      const limit=Math.floor(256/chars.length)*chars.length,byte=new Uint8Array(1);
      do{crypto.getRandomValues(byte);}while(byte[0]>=limit);
      return chars[byte[0]%chars.length];
    }
    const chars=groups.map(pick);
    while(chars.length<24)chars.push(pick(alphabet));
    for(let i=chars.length-1;i>0;i--){
      const limit=Math.floor(256/(i+1))*(i+1),byte=new Uint8Array(1);
      do{crypto.getRandomValues(byte);}while(byte[0]>=limit);
      const j=byte[0]%(i+1);[chars[i],chars[j]]=[chars[j],chars[i]];
    }
    const password=chars.join("");
    $("filePassword").value=password;$("filePasswordConfirm").value=password;
    $("filePassword").type="text";$("filePasswordConfirm").type="text";
    $("toggleFilePasswordBtn").textContent="隱藏";
    note("warn","已產生檔案密碼。請先妥善保存；系統不會記住此密碼。");
  });
  function exportPassword(){
    const password=val("filePassword"),confirm=val("filePasswordConfirm");
    if(password.length<12||!/[a-z]/.test(password)||!/[A-Z]/.test(password)||
       !/[0-9]/.test(password)||!/[!@#$%^&*?._-]/.test(password))
      throw new Error("匯出密碼至少 12 字元，須含英文大小寫、數字及符號");
    if(password!==confirm)throw new Error("兩次輸入的檔案密碼不同");
    return password;
  }
  function exportConfirm(){
    const pending=records.filter(r=>r.registered!==true).length;
    const reminder=pending?"目前尚有 "+pending+" 筆待登錄的紀錄，請記得於校務系統完成登錄後，回到「已存紀錄」勾選確認，以免下次重複登錄。":
      "目前所有紀錄均已標記為已登錄。";
    return window.confirm("本次匯出的輔導紀錄將以密碼加密，請妥善保管密碼，並使用學校允許的資料傳輸方式。\n\n"+reminder+"\n\n確定匯出？");
  }
  async function exportFile(kind,button){
    if(fileBusy||recordMutationBusy||!vaultKey||!records.length)return;
    const session=vaultKey;
    let password;
    try{password=exportPassword();}catch(e){note("warn",e.message);return;}
    if(!exportConfirm())return;
    fileBusy=true;button.disabled=true;
    try{
      const snapshot=records.slice().reverse();
      const blob=kind==="excel"?await V23Transfer.encryptedExcel(snapshot,password):
        await V23Transfer.encryptCsv(snapshot,password);
      const suffix=kind==="excel"?".xlsx":".csv.enc";
      if(session!==vaultKey)return;
      downloadLocal("輔導紀錄_"+todayStr().replace(/-/g,"")+suffix,blob);
      clearPassword();
      note("ok","加密檔案已產生，請妥善保管密碼，勿將密碼與檔案一同寄送。");
    }catch(e){note("bad","加密匯出失敗："+e.message);}
    finally{fileBusy=false;button.disabled=false;password="";}
  }
  $("exportExcelBtn").addEventListener("click",function(){exportFile("excel",this);});
  $("exportEncryptedCsvBtn").addEventListener("click",function(){exportFile("csv",this);});
  $("importEncryptedCsvBtn").addEventListener("click",function(){
    if(!vaultKey||fileBusy)return;
    if(!val("filePassword")){note("warn","請先輸入匯入檔案的密碼。");return;}
    $("encryptedCsvFile").value="";$("encryptedCsvFile").click();
  });
  function makeSummary(incoming){
    const conflicts=[],add=[],skip=[],byId=new Map(records.map(r=>[r.id,r]));
    for(const row of incoming){
      const local=row.id?byId.get(row.id):null;
      if(local){if(V23Transfer.same(local,row))skip.push(row);
        else conflicts.push({incoming:row,local,legacy:false});
      }else if(!row.id){
        const exact=records.find(r=>V23Transfer.same({...r,id:null},row));
        if(exact)skip.push(row);else conflicts.push({incoming:row,local:null,legacy:true});
      }else add.push(row);
    }
    return {incoming,conflicts,add,skip,base:JSON.stringify(records)};
  }
  function showImportDialog(plan){
    pendingImport=plan;
    $("importRecordsSummary").textContent="本次共讀取 "+plan.incoming.length+" 筆；新增 "+plan.add.length+
      " 筆、內容相同 "+plan.skip.length+" 筆、需人工決定 "+plan.conflicts.length+" 筆。匯入不會刪除本機其他紀錄。";
    const list=$("importConflictChoices");list.textContent="";
    plan.conflicts.forEach((item,index)=>{
      const label=document.createElement("label");label.className="field";
      const title=document.createElement("span");
      title.textContent=(index+1)+". "+item.incoming.seat+" 號 "+item.incoming.name+" · "+
        (item.incoming.title||"未設定標題")+(item.legacy?"（舊版無識別碼）":"（同一識別碼內容或狀態不同）");
      const select=document.createElement("select");select.dataset.conflict=String(index);
      const options=item.legacy?[["skip","略過"],["add","新增為另一筆紀錄"]]:
        [["keep","保留本機版本及登錄狀態"],["replace","採用檔案版本及登錄狀態"]];
      options.forEach(([value,text])=>{const option=document.createElement("option");option.value=value;option.textContent=text;select.appendChild(option);});
      label.appendChild(title);label.appendChild(select);list.appendChild(label);
      if(item.local){
        const details=document.createElement("details"),summary=document.createElement("summary");
        const a=V23Transfer.values(item.local),b=V23Transfer.values(item.incoming);
        const status=r=>r.registered?"已登錄":"尚未標記";
        summary.textContent="比較差異（本機"+status(item.local)+"／檔案"+status(item.incoming)+"）";
        details.appendChild(summary);
        a.forEach((value,i)=>{
          if(value===b[i]||i===13)return;
          const p=document.createElement("p");
          const display=x=>[11,12,15].includes(i)&&x?formatDateTime(Number(x))+" ("+x+")":x||"（空白）";
          p.textContent=V23Transfer.HEADERS[i]+"\n本機　"+display(value)+"\n檔案　"+display(b[i]);
          details.appendChild(p);
        });
        list.appendChild(details);
      }
    });
    setAlert($("importRecordsAlert"),"","");
    $("importRecordsDialog").showModal();
  }
  $("encryptedCsvFile").addEventListener("change",async function(){
    const file=this.files[0];if(!file||fileBusy||!vaultKey)return;
    const session=vaultKey;
    const password=val("filePassword");
    if(!password){note("warn","請先輸入檔案密碼。");return;}
    fileBusy=true;$("importEncryptedCsvBtn").disabled=true;
    try{
      const incoming=await V23Transfer.decryptCsv(file,password);
      if(session===vaultKey&&password===val("filePassword"))showImportDialog(makeSummary(incoming));
    }catch(e){note("bad","匯入檢查失敗："+e.message);}
    finally{fileBusy=false;$("importEncryptedCsvBtn").disabled=false;}
  });
  $("cancelImportRecordsBtn").addEventListener("click",clearImport);
  $("confirmImportRecordsBtn").addEventListener("click",async function(){
    if(!vaultKey||!pendingImport||recordMutationBusy)return;
    const plan=pendingImport;
    if(JSON.stringify(records)!==plan.base){setAlert($("importRecordsAlert"),"warn","本機紀錄已變更，請重新選擇檔案。");return;}
    const next=records.slice();
    plan.add.forEach(r=>next.push(r));
    plan.conflicts.forEach((item,index)=>{
      const choice=$("importConflictChoices").querySelector('[data-conflict="'+index+'"]');
      if(item.legacy){if(choice.value==="add")next.push(Object.assign({},item.incoming,{id:localRecordId()}));}
      else if(choice.value==="replace"){
        const at=next.findIndex(r=>r.id===item.incoming.id);
        if(at>=0)next[at]=item.incoming;
      }
    });
    recordMutationBusy=true;this.disabled=true;$("cancelImportRecordsBtn").disabled=true;
    try{
      if(!await persistRecords(next)){setAlert($("importRecordsAlert"),"bad","匯入儲存失敗，原有紀錄未變更。");return;}
      if(currentResult&&currentResult.savedRecordId){
        const id=currentResult.savedRecordId;
        if(records.find(r=>r.id===id)!==next.find(r=>r.id===id))detachChangedResult(id);
      }
      records=next;renderRecords();clearImport();clearPassword();
      note("ok","紀錄已匯入本機，請依規定清理不再需要的傳輸檔案及備份副本。");
    }finally{recordMutationBusy=false;this.disabled=false;$("cancelImportRecordsBtn").disabled=false;}
  });
  $("importRecordsDialog").addEventListener("cancel",event=>{
    event.preventDefault();if(!recordMutationBusy)clearImport();
  });
})();
