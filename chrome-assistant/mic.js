const check=document.getElementById("check");
const result=document.getElementById("result");
const level=document.getElementById("level");
check.onclick=async()=>{
  check.disabled=true;
  let stream,ctx;
  try {
    result.textContent="Ожидаем разрешение браузера…";
    ctx=new AudioContext();
    await ctx.resume();
    stream=await navigator.mediaDevices.getUserMedia({audio:true});
    const meter=ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(meter);
    const samples=new Float32Array(meter.fftSize);
    result.textContent="Говорите… "+stream.getAudioTracks()[0].label;
    let peak=0;
    for(let i=0;i<100;i++){
      await new Promise(resolve=>setTimeout(resolve,50));
      meter.getFloatTimeDomainData(samples);
      level.value=Math.max(...samples.map(Math.abs))*4;
      peak=Math.max(peak,level.value);
    }
    result.textContent=peak>0.08?"Микрофон работает. Сигнал получен.":"Доступ есть, но сигнал слабый. Проверьте выбранное устройство ввода и кнопку отключения звука на гарнитуре.";
  } catch(e) {
    result.textContent=e.name==="NotAllowedError"?
      "Доступ запрещён. Проверьте разрешение для расширения и доступ Яндекс Браузера к микрофону в настройках конфиденциальности macOS.":
      "Не удалось открыть микрофон · "+e.name;
  } finally {
    stream?.getTracks().forEach(t=>t.stop());
    ctx?.close();
    check.disabled=false;
  }
};
