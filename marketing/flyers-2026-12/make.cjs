// Redraws the flyers and poster in this folder: node marketing/flyers-2026-12/make.cjs (needs Playwright).
const {chromium}=require('playwright'); const QR=require('qrcode'); const fs=require('fs'); const path=require('path')
process.chdir(__dirname)
const F=path.join(__dirname,'../../public/fonts/'); const b64=f=>fs.readFileSync(F+f).toString('base64')
const logo=(h,mark,star,ink)=>`<svg viewBox="0 0 98 32" height="${h}" width="${h*98/32}" style="display:block;flex:none"><path d="M12.5 3.6 23.2 7.1v8.9c0 6.5-4.4 11.1-10.7 13.2C6.2 27.1 1.8 22.5 1.8 16V7.1z" fill="${mark}"/><path d="m12.5 9.6 1.83 3.84 4.22.53-3.1 2.9.81 4.17-3.76-2.04-3.76 2.04.81-4.17-3.1-2.9 4.22-.53z" fill="${star}"/><text x="31" y="23.4" font-family="Onest" font-weight="700" font-size="21.5" letter-spacing="-.6" fill="${ink}">FYPro</text></svg>`
const white=h=>logo(h,'#fff','#1556FF','#fff'), color=h=>logo(h,'#1556FF','#fff','#0A1433')
const css=`@font-face{font-family:Onest;font-weight:700;src:url(data:font/ttf;base64,${b64('Onest-Bold.ttf')})}@font-face{font-family:Onest;font-weight:400;src:url(data:font/ttf;base64,${b64('Onest-Regular.ttf')})}
*{box-sizing:border-box;margin:0;padding:0}body{font-family:Onest;color:#0A1433;-webkit-print-color-adjust:exact}
.a{position:relative;overflow:hidden;display:flex;flex-direction:column}h1{font-weight:700;letter-spacing:-.045em;line-height:1.02}
.paper{background:#fff;border-radius:36px;box-shadow:0 50px 90px -40px rgba(4,16,63,.6)}
mark{color:inherit;border-radius:.16em;padding:.04em .12em;margin:0 -.12em;-webkit-box-decoration-break:clone}.am{background:#FFE7C2}.rd{background:#FFEDEF;box-shadow:inset 0 -.07em #D0283A}.bl{background:#D5E2FF}.gr{background:#CDF3E1}
.n{background:#fff;border:2px solid #E1E7F5;border-radius:26px;box-shadow:0 26px 50px -26px rgba(10,20,51,.45);color:#3A4568}.n b{display:flex;align-items:center;gap:.5em;color:#0A1433;margin-bottom:.15em}.n b:before{content:'';width:.6em;height:.6em;border-radius:50%;background:var(--d)}
.url{font-weight:700;letter-spacing:-.03em}`
const para=`The study will survey <mark class="am">some traders</mark> in Mushin market. <mark class="rd">50 questionnaires</mark> will be shared because of limited time.`
const wave=[8,14,22,30,18,26,34,20,12,24,32,16,10,22,28,14,8,18,26,12,20,30,16,10,18,28,34,22,14,8]
const pages=qr=>({
status:[1080,1920,`<div class="a" style="width:1080px;height:1920px;background:#1556FF;padding:150px 72px 170px;color:#fff">
 ${white(76)}
 <h1 style="font-size:116px;margin-top:48px">Would your<br>supervisor<br>accept this?</h1>
 <div class="paper" style="margin-top:52px;color:#0A1433;padding:44px 50px 170px"><b style="font-size:46px;letter-spacing:-.03em">3.2 Sample</b><p style="font-size:47px;line-height:1.5;margin-top:20px">${para}</p></div>
 <div style="display:grid;gap:22px;margin:-136px -28px 0 84px;font-size:34px;line-height:1.35;position:relative">
  <div class="n" style="--d:#F08A00;padding:26px 34px"><b>Too vague</b>Which traders? Name the group you can count.</div>
  <div class="n" style="--d:#D0283A;padding:26px 34px"><b>Your panel will stop here</b>Show how you got 50 people.</div></div>
 <div style="margin-top:auto"><p style="font-size:52px;font-weight:700;letter-spacing:-.03em;line-height:1.18">See what to fix in your own chapter. Your first review is free.</p>
 <div class="url" style="display:inline-block;margin-top:34px;background:#fff;color:#0E41CC;border-radius:24px;padding:24px 44px;font-size:54px">fypro.com.ng</div></div></div>`],
drafting:[1080,1350,`<div class="a" style="width:1080px;height:1350px;background:#F3F6FE;padding:64px 68px 0">
 ${color(66)}
 <h1 style="font-size:138px;margin-top:46px">Stuck on Chapter Two?</h1>
 <p style="font-size:42px;line-height:1.38;color:#3A4568;margin-top:28px;max-width:21em">Get a first draft that cites real papers. <br>Check it, then make it yours.</p>
 <div class="paper" style="margin-top:42px;padding:42px 48px 146px"><b style="font-size:38px;letter-spacing:-.03em">2.1 Theoretical Framework</b><p style="font-size:38px;line-height:1.5;margin-top:14px">The easier a tool looks, the more likely people are to use it <mark class="bl">(Davis, 1989)</mark>.</p></div>
 <div class="n" style="--d:#0BA36A;position:relative;margin:-112px -24px 0 120px;padding:26px 34px;font-size:30px;line-height:1.4"><b>The paper it came from</b>Davis, F. D. (1989). Perceived usefulness, perceived ease of use, and user acceptance of information technology. <i>MIS Quarterly, 13</i>(3), 319–340.</div>
 <div style="margin:auto -68px 0;background:#1556FF;color:#fff;padding:44px 68px;display:flex;justify-content:space-between;align-items:center"><span style="font-size:42px;font-weight:700;letter-spacing:-.03em;line-height:1.2">3 free section drafts<br><span style="font-weight:400;font-size:34px;letter-spacing:0">No card needed</span></span><span class="url" style="background:#fff;color:#0E41CC;border-radius:22px;padding:20px 36px;font-size:46px">fypro.com.ng</span></div></div>`],
defence:[1080,1350,`<div class="a" style="width:1080px;height:1350px;background:#0A1433;padding:64px 68px 68px;color:#fff">
 ${logo(66,'#1556FF','#fff','#fff')}
 <p style="font-size:38px;color:#9DB4FF;font-weight:700;margin-top:64px">The Methodologist asks</p>
 <h1 style="font-size:138px;margin-top:14px">“How did you get 50 people?”</h1>
 <div style="display:flex;align-items:center;gap:13px;height:110px;margin-top:40px;flex:none">${wave.map((h,i)=>`<i style="width:14px;border-radius:9px;height:${h*3.1}px;background:${i<19?'#1556FF':'#1B2959'}"></i>`).join('')}</div>
 <div style="margin-top:auto"><p style="font-size:56px;font-weight:700;letter-spacing:-.035em;line-height:1.12">Answer it here <br>before you answer it in the room.</p>
 <p style="font-size:38px;line-height:1.4;color:#B5C0E4;margin-top:22px">Practise your defence with three AI examiners who know your topic. The first one is free.</p>
 <div class="url" style="display:inline-block;margin-top:38px;background:#fff;color:#0E41CC;border-radius:22px;padding:20px 38px;font-size:48px">fypro.com.ng</div></div></div>`],
poster:[1123,1587,`<div class="a" style="width:1123px;height:1587px;background:#fff">
 <div style="padding:64px 72px 0">${color(70)}<h1 style="font-size:136px;margin-top:44px">Final year<br>project?<br>Do it properly.</h1><p style="font-size:38px;line-height:1.38;color:#3A4568;margin-top:26px;max-width:24em">Check your topic, write each chapter, and practise your defence before the real one.</p></div>
 <div style="flex:1;margin-top:170px;background:#1556FF;color:#fff;padding:0 72px 60px;display:flex;flex-direction:column">
  <div style="display:grid;grid-template-columns:1.32fr 1fr;margin-top:-128px;color:#0A1433" class="paper"><div style="padding:40px 44px 46px"><b style="font-size:32px;letter-spacing:-.03em">3.2 Sample</b><p style="font-size:33px;line-height:1.52;margin-top:12px">${para}</p></div>
   <div style="background:#F3F6FE;border-radius:0 36px 36px 0;padding:32px 28px;display:grid;gap:16px;align-content:center;font-size:24px;line-height:1.38"><div class="n" style="--d:#F08A00;padding:18px 22px;border-radius:20px"><b>Too vague</b>Which traders? Name the group you can count.</div><div class="n" style="--d:#D0283A;padding:18px 22px;border-radius:20px"><b>Your panel will stop here</b>Show how you got 50.</div></div></div>
  <div style="margin-top:auto;display:flex;gap:52px;align-items:center;justify-content:space-between"><div><p style="font-size:62px;font-weight:700;letter-spacing:-.035em;line-height:1.1">Your first chapter review is free.</p><p style="font-size:33px;line-height:1.4;margin-top:20px">Scan to start, or go to <b>fypro.com.ng</b></p><p style="font-size:29px;line-height:1.4;margin-top:8px">No card needed.<br>Student Plan ₦2,000, one payment.</p></div>
  <div style="background:#fff;border-radius:32px;padding:24px;flex:none;width:330px;height:330px">${qr}</div></div></div></div>`]})
;(async()=>{const qr=(await QR.toString('https://www.fypro.com.ng/?utm_source=poster',{type:'svg',margin:0,errorCorrectionLevel:'M',color:{dark:'#0A1433'}}))
const b=await chromium.launch(); await Promise.all(Object.entries(pages(qr)).map(async([k,[w,h,html]])=>{const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:k==='poster'?2:1.5}); await p.setContent(`<style>@page{size:297mm 420mm;margin:0}${css}</style>${html}`); await p.evaluate(()=>document.fonts.ready); await p.waitForTimeout(300)
 const over=await p.evaluate(()=>{const a=document.querySelector('.a');return [a.scrollHeight-a.clientHeight,a.scrollWidth-a.clientWidth]}); console.log(k,'overflow',over)
 await p.screenshot({path:`fypro-${k}.png`}); if(k==='poster') await p.pdf({path:'fypro-poster-A3.pdf',width:'297mm',height:'420mm',printBackground:true,pageRanges:'1'})})); await b.close()})()
