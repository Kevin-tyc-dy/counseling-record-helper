(function(root){
  "use strict";
  const HEADERS=["日期","座號","姓名","紀錄標題","原始輸入","輔導紀錄","輔導策略","建議補充資訊","校務系統登錄狀態","登錄確認時間","紀錄識別碼","建立時間戳記","最後修改時間戳記","紀錄日期","原始輸入初始版本","登錄確認時間戳記"];
  const CSV_HEADERS=HEADERS.concat(["公式防護欄位索引"]);
  const MAX_FILE=30*1024*1024, MAX_ROWS=10000;
  function section(r){
    return (r.record!=null||r.strategy!=null||r.additionalInfo!=null)?
      {record:r.record||"",strategy:r.strategy||"",additionalInfo:r.additionalInfo||""}:
      parseRecordSections(r.result||"");
  }
  function values(r){
    const s=section(r);
    return [(r.recordDate||todayStr(new Date(r.ts))).replace(/-/g,"/"),String(r.seat||""),r.name||"",r.title||"",
      r.original||"",s.record,s.strategy,s.additionalInfo,r.registered===true?"已登錄":"尚未標記",
      r.registered===true&&r.registeredAt?formatDateTime(r.registeredAt):"",r.id||"",String(r.ts||""),
      r.updatedAt?String(r.updatedAt):"",r.recordDate||todayStr(new Date(r.ts)),r.originalInitial||"",
      r.registered===true&&r.registeredAt?String(r.registeredAt):""];
  }
  function csvCell(value){return '"'+String(value==null?"":value).replace(/"/g,'""')+'"';}
  function toCsv(records){
    const rows=[CSV_HEADERS].concat(records.map(r=>{
      const row=values(r),escaped=[];
      const guarded=row.map((cell,index)=>{
        if(/^[\s\uFEFF]*[=+@\-\t\r]/.test(cell)){escaped.push(index);return "'"+cell;}
        return cell;
      });
      return guarded.concat([escaped.join(";")]);
    }));
    return "\uFEFF"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
  }
  function csvRows(text){
    const rows=[];let row=[],field="",quoted=false,afterQuote=false;
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(quoted){
        if(ch==='"'){
          if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;afterQuote=true;}
        }else field+=ch;
      }else if(afterQuote){
        if(ch===','){row.push(field);field="";afterQuote=false;}
        else if(ch==='\r'||ch==='\n'){
          if(ch==='\r'&&text[i+1]==='\n')i++;
          row.push(field);rows.push(row);row=[];field="";afterQuote=false;
        }else throw new Error("CSV 引號結構不正確");
      }else if(ch==='"'){
        if(field)throw new Error("CSV 引號位置不正確");
        quoted=true;
      }else if(ch===','){row.push(field);field="";}
      else if(ch==='\r'||ch==='\n'){
        if(ch==='\r'&&text[i+1]==='\n')i++;
        row.push(field);rows.push(row);row=[];field="";
      }else field+=ch;
      if(rows.length>MAX_ROWS+1)throw new Error("檔案紀錄筆數超過上限");
    }
    if(quoted)throw new Error("CSV 引號未結束");
    if(afterQuote||field||row.length){row.push(field);rows.push(row);}
    return rows;
  }
  function parseCsv(text){
    if(typeof text!=="string"||!text.startsWith("\uFEFF"))throw new Error("CSV 缺少 UTF-8 BOM");
    const rows=csvRows(text.slice(1));
    if(rows.length<2||rows.length>MAX_ROWS+1||rows[0].length!==CSV_HEADERS.length||rows[0].some((x,i)=>x!==CSV_HEADERS[i]))
      throw new Error("CSV 欄位與本版格式不符");
    const seen=new Set();
    return rows.slice(1).map((cells,index)=>{
      if(cells.length!==CSV_HEADERS.length)throw new Error("第 "+(index+2)+" 列欄位數量錯誤");
      const escaped=cells.pop();
      if(escaped&&!/^\d{1,2}(;\d{1,2})*$/.test(escaped))throw new Error("CSV 公式防護資訊錯誤");
      const positions=escaped?escaped.split(";").map(Number):[];
      if(new Set(positions).size!==positions.length||positions.some(n=>n>=HEADERS.length))
        throw new Error("CSV 公式防護資訊錯誤");
      positions.forEach(n=>{
        if(!cells[n].startsWith("'"))throw new Error("CSV 公式防護資訊錯誤");
        cells[n]=cells[n].slice(1);
      });
      const [date,seat,name,title,original,body,strategy,additional,status,confirmed,id,ts,updated,recordDate,originalInitial,confirmedTs]=cells;
      const n=Number(seat),created=Number(ts),changed=updated?Number(updated):null;
      const parsedDate=new Date(recordDate+"T12:00:00Z");
      if(!/^\d{1,3}$/.test(seat)||n<1||n>999||!/^\d{1,15}$/.test(ts)||created<=0||
         (id&&(!id.trim()||id.length>256))||(updated&&!/^\d{1,15}$/.test(updated))||
         (updated&&(!Number.isSafeInteger(changed)||changed<created))||!name.trim()||!body.trim()||
         !/^\d{4}-\d{2}-\d{2}$/.test(recordDate)||Number.isNaN(parsedDate.getTime())||
         parsedDate.toISOString().slice(0,10)!==recordDate||date!==recordDate.replace(/-/g,"/")||
         !['已登錄','尚未標記'].includes(status))
        throw new Error("第 "+(index+2)+" 列資料格式錯誤");
      if(id){if(seen.has(id))throw new Error("檔案有重複識別碼");seen.add(id);}
      let registeredAt=null;
      if(status==='已登錄'){
        if(!confirmed)throw new Error("第 "+(index+2)+" 列缺少登錄時間");
        const parsed=Number(confirmedTs);
        if(!/^\d{1,15}$/.test(confirmedTs)||parsed<=0)throw new Error("第 "+(index+2)+" 列登錄時間錯誤");
        registeredAt=parsed;
      }else if(confirmed||confirmedTs)throw new Error("未登錄紀錄不得有登錄時間");
      return {id:id||null,ts:created,updatedAt:changed,recordDate,seat:n,name,title,
        original,originalInitial:originalInitial||undefined,record:body,result:body,strategy,
        additionalInfo:additional,registered:status==='已登錄',registeredAt};
    });
  }
  function checkEnvelope(envelope){
    if(!envelope||envelope.kind!=="counsel-records-csv"||envelope.version!==1||
       envelope.algorithm!=="AES-256-GCM"||envelope.kdf!=="PBKDF2-SHA-256"||
       envelope.iterations!==310000||typeof envelope.ciphertext!=="string"||
       typeof envelope.salt!=="string"||typeof envelope.iv!=="string"||
       atob(envelope.salt).length!==16||atob(envelope.iv).length!==12)
      throw new Error("加密檔案格式或參數不支援");
  }
  async function encryptCsv(records,password){
    const salt=CounselVault.random(16),key=await CounselVault.derive(password,salt);
    const csv=toCsv(records);
    parseCsv(csv);
    const envelope=await CounselVault.seal(csv,key,salt);
    envelope.kind="counsel-records-csv";
    const file=new Blob([JSON.stringify(envelope)],{type:"application/octet-stream"});
    if(file.size>MAX_FILE)throw new Error("檔案超過可匯入的 30 MB 上限");
    return file;
  }
  async function decryptCsv(file,password){
    if(file.size>MAX_FILE||file.size<100)throw new Error("檔案大小不合理或超過 30 MB");
    let envelope;
    try{envelope=JSON.parse(await file.text());checkEnvelope(envelope);}
    catch(e){throw new Error("加密檔案格式或參數不支援");}
    const key=await CounselVault.derive(password,CounselVault.saltOf(envelope));
    return parseCsv(await CounselVault.open(envelope,key));
  }
  function same(a,b){return JSON.stringify(values(a))===JSON.stringify(values(b));}
  async function encryptedExcel(records,password){
    if(!root.XlsxPopulate)throw new Error("Excel 加密元件未載入");
    const workbook=await XlsxPopulate.fromBlankAsync(),sheet=workbook.sheet(0);
    sheet.name("輔導紀錄");
    const rows=[HEADERS].concat(records.map(values));
    rows.forEach((row,i)=>row.forEach((value,j)=>sheet.cell(i+1,j+1).value(String(value))));
    sheet.range("A1:P1").style("bold",true).style("fill","0E6E5C").style("fontColor","FFFFFF");
    sheet.range("A1:P"+Math.max(2,rows.length)).style("wrapText",true);
    sheet.freezePanes(0,1);
    sheet.autoFilter(sheet.range("A1:P"+Math.max(2,rows.length)));
    [16,10,15,30,45,65,38,38,18,23,40,22,22,16,45,22].forEach((width,i)=>sheet.column(i+1).width(width));
    records.forEach((r,i)=>{if(r.registered===true)sheet.cell(i+2,9).style("fill","E2F0EC");
      else sheet.cell(i+2,9).style("fill","FDF3E0");});
    const blob=await workbook.outputAsync({type:"blob",password});
    const bytes=new Uint8Array(await blob.slice(0,8).arrayBuffer());
    if(bytes.length!==8||bytes[0]!==0xD0||bytes[1]!==0xCF||bytes[2]!==0x11||bytes[3]!==0xE0)
      throw new Error("Excel 檔案未通過加密格式檢查");
    return blob;
  }
  root.V23Transfer={HEADERS,values,toCsv,csvRows,parseCsv,encryptCsv,decryptCsv,same,encryptedExcel};
})(globalThis);
