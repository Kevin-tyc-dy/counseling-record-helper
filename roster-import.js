(function(){
  "use strict";
  const file=$("rosterFile"), dialog=$("rosterPreview"), sheet=$("rosterSheet");
  const confirm=$("saveRosterFile"), cancel=$("cancelRoster"), pick=$("pickRoster");
  const sample="座號,姓名\r\n1,王小明\r\n2,陳小華\r\n";
  $("rosterSample").onclick=()=>downloadLocal("學生名單範例.csv",new Blob(["\uFEFF",sample],{type:"text/csv;charset=utf-8"}));
  pick.onclick=()=>{if(vaultKey&&!rosterMutationBusy)file.click();};
  let source=null,base="",changes=[];
  const clean=x=>String(x??"").trim();
  function readCsv(bytes){
    let raw;
    try{raw=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}
    catch(e){raw=new TextDecoder("big5",{fatal:true}).decode(bytes);}
    return V23Transfer.csvRows(raw);
  }
  function excelRows(ws){
    const range=ws.usedRange();
    if(!range)return [];
    const end=range.endCell();
    if(end.rowNumber()>10000||end.columnNumber()>256)throw Error("工作表範圍過大，請只保留名單欄位後重試。");
    const rows=[];
    for(let i=1;i<=end.rowNumber();i++){
      const row=ws.row(i),r=[];
      if(row.maxUsedColumnNumber()){
        for(let j=1;j<=row.maxUsedColumnNumber();j++){
          const cell=row.cell(j),v=cell.value();
          r.push(cell.formula()!=null?"=公式":v&&typeof v.text==="function"?v.text():v);
        }
      }
      rows.push(r);
    }
    return rows;
  }
  function parse(rows){
    const data=rows.map((cells,i)=>({cells:cells.map(clean),line:i+1})).filter(r=>r.cells.some(Boolean));
    let a=0,b=1;
    const heading=data.findIndex(({cells})=>{
      const labels=cells.map(x=>x.replace(/\s/g,""));
      const seats=[],names=[];
      labels.forEach((x,i)=>{
        if(/^(學生)?座號$/.test(x))seats.push(i);
        if(/^(學生)?姓名$/.test(x))names.push(i);
      });
      if(!seats.length||!names.length)return false;
      if(seats.length!==1||names.length!==1)throw Error("座號與姓名欄各需一欄，請確認表頭。");
      a=seats[0];b=names[0];return true;
    });
    const entries=new Map(),errors=[];
    for(const {cells,line} of data.slice(heading+1)){
      const raw=(cells[a]||"").normalize("NFKC").replace(/\s*號$/,"");
      const name=cells[b]||"",seat=Number(raw);
      if(!raw&&!name)continue;
      let error="";
      if(!/^\d{1,3}$/.test(raw)||seat<1)error="座號須為 1–999";
      else if(!name||/^[=+\-@]|[\x00-\x1f]|^\d+$/.test(name))error="請填寫純文字姓名";
      else if(entries.has(seat)&&entries.get(seat)!==name)error=seat+" 號對應多個姓名";
      if(error)errors.push("第 "+line+" 列"+error);
      else entries.set(seat,name);
    }
    if(errors.length)throw Error(errors.slice(0,4).join("；")+(errors.length>4?" 等 "+errors.length+" 處":"")+"。請修正後重新選檔。");
    if(!entries.size)throw Error("找不到學生。請使用「座號」「姓名」兩欄，或依此順序填入前兩欄。");
    return entries;
  }
  function preview(){
    changes=[];confirm.disabled=true;
    $("rosterRows").replaceChildren();
    $("rosterSummary").textContent="";
    setAlert($("rosterProblem"),"","");
    try{
      const entries=parse(source.rows||excelRows(source.sheets[sheet.selectedIndex]));
      const local=new Map(roster.students.map(s=>[s.seat,s.name]));
      let added=0,same=0,conflicts=0;
      for(const [seat,name] of entries){
        const old=local.get(seat),row=document.createElement("div");
        row.style.cssText="padding:8px 0;border-bottom:1px solid var(--line)";
        if(old===name){same++;row.textContent=seat+" 號　"+name+"（相同，略過）";}
        else if(old==null){added++;row.textContent=seat+" 號　"+name+"（新增）";changes.push({seat,name});}
        else{
          conflicts++;
          const label=document.createElement("label"),box=document.createElement("input");
          box.type="checkbox";label.append(box," 更新 "+seat+" 號　"+old+" → "+name);
          row.append(label);changes.push({seat,name,box});
          box.onchange=check;
        }
        $("rosterRows").append(row);
      }
      $("rosterSummary").textContent="新增 "+added+" 位、相同 "+same+" 位、座號衝突 "+conflicts+" 位。"+(conflicts?"勾選才更新姓名。":"")+"其他學生會保留。";
      check();
    }catch(e){setAlert($("rosterProblem"),"bad",e.message);}
  }
  function selected(){return changes.filter(x=>!x.box||x.box.checked);}
  function check(){
    const chosen=selected();
    const result=new Map(roster.students.map(s=>[s.seat,s.name]));
    chosen.forEach(x=>result.set(x.seat,x.name));
    const names=new Map();
    for(const [seat,name] of result){
      if(names.has(name)){
        confirm.disabled=true;
        setAlert($("rosterProblem"),"warn",names.get(name)+" 號與 "+seat+" 號同名，個資檢核無法區分，請先確認名單。");
        return;
      }
      names.set(name,seat);
    }
    setAlert($("rosterProblem"),"","");
    confirm.disabled=!chosen.length;
    confirm.textContent="確認匯入 "+chosen.length+" 位";
  }
  file.onchange=async()=>{
    const f=file.files[0],key=vaultKey;
    file.value="";
    if(!f||!key||rosterMutationBusy)return;
    pick.disabled=true;
    try{
      if(!f.size||f.size>5*1024*1024)throw Error("請選擇非空白、5 MB 以內的名單。");
      let input;
      if(/\.csv$/i.test(f.name))input={rows:readCsv(await f.arrayBuffer())};
      else if(/\.xlsx$/i.test(f.name)){
        try{input={sheets:(await XlsxPopulate.fromDataAsync(f)).sheets()};}
        catch(e){throw Error("Excel 讀取失敗，請另存成未加密的 .xlsx 或 CSV。");}
      }else throw Error("請選擇 CSV 或 Excel 活頁簿（.xlsx）。舊版 .xls 請先另存新檔。");
      if(key!==vaultKey||$("page-roster").hidden)return;
      source=input;base=JSON.stringify(roster.students);
      sheet.replaceChildren();
      (input.sheets||[]).forEach((s,i)=>sheet.add(new Option(s.name(),String(i))));
      $("sheetField").hidden=sheet.length<2;
      preview();dialog.showModal();
    }catch(e){if(key===vaultKey)setAlert($("rosterAlert"),"bad",e.message);}
    finally{pick.disabled=false;}
  };
  sheet.onchange=preview;
  cancel.onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(rosterMutationBusy)e.preventDefault();};
  dialog.onclose=()=>{
    source=null;base="";changes=[];sheet.replaceChildren();
    $("rosterRows").replaceChildren();$("rosterSummary").textContent="";
    setAlert($("rosterProblem"),"","");
  };
  confirm.onclick=async()=>{
    if(!vaultKey||rosterMutationBusy||!source)return;
    if(base!==JSON.stringify(roster.students)){
      setAlert($("rosterProblem"),"warn","名單已有變更，請取消並重新選檔。");return;
    }
    const next=new Map(roster.students.map(s=>[s.seat,s]));
    const chosen=selected();
    chosen.forEach(({seat,name})=>next.set(seat,{seat,name}));
    const students=Array.from(next.values()).sort((a,b)=>a.seat-b.seat);
    rosterMutationBusy=true;confirm.disabled=cancel.disabled=sheet.disabled=true;
    $("rosterRows").inert=true;
    try{
      if(!await persistRoster(students)){
        setAlert($("rosterProblem"),"bad","名單儲存失敗，原名單已保留。請檢查儲存空間再試。");return;
      }
      roster.students=students;
      renderRoster();updateParse();dialog.close();
      setAlert($("rosterAlert"),"ok","已匯入 "+chosen.length+" 位，目前名單共 "+students.length+" 位。");
    }finally{
      rosterMutationBusy=false;confirm.disabled=cancel.disabled=sheet.disabled=false;
      $("rosterRows").inert=false;
    }
  };
})();
