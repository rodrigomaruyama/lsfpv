(function(){
  'use strict';
  const form=document.getElementById('module-form');
  const find=id=>document.getElementById(id);
  const serial=form.elements.namedItem('serial');
  const barcodePhoto=form.elements.namedItem('Código de barras');
  const labelPhoto=form.elements.namedItem('Etiqueta de identificação');
  const cameraButton=find('scan-camera');const photoButton=find('scan-photo');
  const labelButton=find('extract-label');const barcodeStatus=find('barcode-status');const labelStatus=find('label-status');
  const video=find('barcode-video');const cameraPanel=find('barcode-camera-panel');
  let controls=null,cameraEpoch=0,photoEpoch=0,labelEpoch=0,suppressPhoto=false,pendingLabel=false;
  const reader=()=>new window.ZXingBrowser.BrowserMultiFormatReader();
  const status=(target,message,error=false)=>{target.textContent=message;target.classList.toggle('error',error)};
  function applySerial(code){
    const value=String(code||'').trim();if(!value){status(barcodeStatus,'O código não contém um número legível.',true);return}
    if(serial.value.trim()&&serial.value.trim()!==value){status(barcodeStatus,'Código identificado: '+value+'. O número informado é diferente.');const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='Usar código identificado';button.addEventListener('click',()=>{serial.value=value;status(barcodeStatus,'Número de série preenchido. Confira antes de salvar.')});barcodeStatus.append(document.createElement('br'),button);return}
    serial.value=value;status(barcodeStatus,'Número de série identificado: '+value+'. Confira antes de salvar.');
  }
  async function decodePhoto(){
    const file=barcodePhoto.files[0];if(!file||!barcodePhoto.checkValidity()){status(barcodeStatus,'Selecione uma fotografia válida do código de barras.',true);return}
    const epoch=++photoEpoch;photoButton.disabled=true;status(barcodeStatus,'Lendo código de barras na fotografia…');const url=URL.createObjectURL(file);
    try{const result=await reader().decodeFromImageUrl(url);if(epoch===photoEpoch)applySerial(result.getText())}catch{if(epoch===photoEpoch)status(barcodeStatus,'Não foi possível identificar o código. Fotografe-o de perto, com foco e boa iluminação, ou digite o serial.',true)}finally{URL.revokeObjectURL(url);if(epoch===photoEpoch)photoButton.disabled=false}
  }
  function stopCamera(){
    cameraEpoch++;if(controls){controls.stop();controls=null}if(video.srcObject){video.srcObject.getTracks().forEach(track=>track.stop());video.srcObject=null}cameraPanel.hidden=true;cameraButton.disabled=false;
  }
  function storeCameraFrame(canvas,epoch){
    canvas.toBlob(blob=>{if(epoch!==cameraEpoch||!blob||!form.closest('.page').classList.contains('visible'))return;try{const transfer=new DataTransfer();transfer.items.add(new File([blob],'codigo-de-barras.jpg',{type:'image/jpeg'}));barcodePhoto.files=transfer.files;suppressPhoto=true;barcodePhoto.dispatchEvent(new Event('change',{bubbles:true}));suppressPhoto=false}catch{status(barcodeStatus,barcodeStatus.textContent+' Anexe também a fotografia do código.')}},'image/jpeg',0.9);
  }
  async function startCamera(){
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){status(barcodeStatus,'A câmera exige uma página HTTPS e permissão do navegador. Selecione uma fotografia.',true);return}
    if(!window.ZXingBrowser){status(barcodeStatus,'Leitor indisponível. Recarregue a página.',true);return}
    ++photoEpoch;photoButton.disabled=false;stopCamera();const epoch=cameraEpoch;cameraPanel.hidden=false;cameraButton.disabled=true;status(barcodeStatus,'Aponte a câmera traseira para o código de barras.');
    try{
      const session=await reader().decodeFromConstraints({video:{facingMode:{ideal:'environment'}},audio:false},video,(result,error,sessionControls)=>{
        if(epoch!==cameraEpoch){sessionControls.stop();return}if(!result)return;
        const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;if(canvas.width&&canvas.height)canvas.getContext('2d').drawImage(video,0,0);
        sessionControls.stop();stopCamera();applySerial(result.getText());if(canvas.width&&canvas.height)storeCameraFrame(canvas,cameraEpoch);
      });
      if(epoch!==cameraEpoch)session.stop();else controls=session;
    }catch{if(epoch===cameraEpoch){stopCamera();status(barcodeStatus,'Não foi possível acessar a câmera. Confira a permissão ou selecione uma fotografia.',true)}}
  }
  function imageDataUrl(file){return new Promise((resolve,reject)=>{const url=URL.createObjectURL(file);const img=new Image();img.onload=()=>{try{const scale=Math.min(1,2400/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL('image/jpeg',0.92))}catch(error){reject(error)}finally{URL.revokeObjectURL(url)}};img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Não foi possível abrir a fotografia. Use JPEG ou PNG.'))};img.src=url})}
  const labelFields={serial:'serial',brand:'brand',model:'model',pmax:'Pmax (Wp)',voc:'Voc (V)',isc:'Isc (A)',vmp:'Vmp (V)',imp:'Imp (A)'};
  function applyLabel(fields){
    const conflicts=[];let filled=0;
    for(const [key,name] of Object.entries(labelFields)){const value=fields[key];const input=form.elements.namedItem(name);if(value===null||value===undefined||value==='')continue;const suggestion=String(value);if(input.value&&input.value!==suggestion){conflicts.push({input,name,suggestion});continue}input.value=suggestion;filled++}
    if(!filled&&!conflicts.length){status(labelStatus,'Nenhum dado legível foi identificado. Confira a imagem ou preencha manualmente.',true);return}
    status(labelStatus,filled+' campo(s) preenchido(s). Confira os valores na etiqueta antes de salvar.');
    if(conflicts.length){const list=document.createElement('ul');conflicts.forEach(({name,suggestion})=>{const item=document.createElement('li');item.textContent=name+': '+suggestion;list.append(item)});const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='Aplicar sugestões divergentes';button.onclick=()=>{conflicts.forEach(({input,suggestion})=>input.value=suggestion);status(labelStatus,'Sugestões aplicadas. Confira os valores antes de salvar.')};labelStatus.append(document.createTextNode(' Outros valores identificados:'),list,button)}
  }
  async function extractLabel(){
    if(!window.PortalAuth.cloud){status(labelStatus,'A extração por IA será habilitada após configurar a autenticação e a função de leitura de etiquetas no Supabase.',true);return}
    const file=labelPhoto.files[0];if(!file){pendingLabel=true;labelPhoto.click();return}if(!labelPhoto.checkValidity()){status(labelStatus,'Selecione uma fotografia válida da etiqueta.',true);return}
    const epoch=++labelEpoch;labelButton.disabled=true;status(labelStatus,'Analisando a etiqueta…');
    try{const image=await imageDataUrl(file);if(image.length>8_000_000)throw new Error('A fotografia é muito grande para análise. Use uma imagem JPEG menor.');const data=await window.PortalAuth.extractLabel(image);if(epoch===labelEpoch)applyLabel(data)}catch(error){if(epoch===labelEpoch)status(labelStatus,error.message||'A extração da etiqueta falhou.',true)}finally{if(epoch===labelEpoch)labelButton.disabled=false}
  }
  function resetReaders(){stopCamera();photoEpoch++;labelEpoch++;photoButton.disabled=false;labelButton.disabled=false;pendingLabel=false;status(barcodeStatus,'');status(labelStatus,'')}
  barcodePhoto.removeAttribute('capture');labelPhoto.removeAttribute('capture');
  photoButton.onclick=()=>{if(barcodePhoto.files.length)decodePhoto();else barcodePhoto.click()};
  barcodePhoto.addEventListener('change',()=>{if(!suppressPhoto){stopCamera();if(barcodePhoto.files.length&&barcodePhoto.checkValidity())decodePhoto();else{photoEpoch++;photoButton.disabled=false;status(barcodeStatus,'')}}});
  cameraButton.onclick=startCamera;find('scan-stop').onclick=()=>{stopCamera();status(barcodeStatus,'Leitura encerrada.')};
  labelButton.onclick=extractLabel;labelPhoto.addEventListener('change',()=>{labelEpoch++;labelButton.disabled=false;status(labelStatus,'');if(pendingLabel){pendingLabel=false;extractLabel()}});labelPhoto.addEventListener('cancel',()=>{pendingLabel=false});
  form.addEventListener('reset',resetReaders);window.addEventListener('hashchange',()=>{if(location.hash!=='#cadastro'){resetReaders()}});window.addEventListener('pagehide',stopCamera);
})();
