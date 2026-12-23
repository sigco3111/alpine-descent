let done = false;
export function injectStyle() { if (done) return; done = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
const CSS = /* css */`
html{font-size:clamp(11.5px,min(1vw,1.7778vh),40px)}
#ui{--red:#e1251b;--yel:#ffd000;--ink:#0d1114;--pad:clamp(22px,3.4rem,140px);--sh:0 0 .45em rgba(8,14,20,.5),0 .02em .09em rgba(8,14,20,.6);
  font-family:"Helvetica Neue",Inter,Helvetica,Arial,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",sans-serif;font-weight:500;font-size:1.0625rem;line-height:1.25;color:#fff;font-variant-numeric:tabular-nums lining-nums;font-feature-settings:"kern";-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none;overflow:hidden}
#ui *{box-sizing:border-box}:where(#ui *){margin:0}#ui [hidden]{display:none!important}
#ui b,#ui strong{font-weight:700}:where(#ui button){font:inherit;color:inherit;background:none;border:0;padding:0;text-align:left;cursor:pointer}

/* --- poster (loader + menu) */
.brand{position:absolute;left:var(--pad);top:calc(var(--pad) - .3rem)}
.brand .cross{position:absolute;left:0;top:.35rem;width:5.4rem;height:5.4rem;display:block}
.brand h1{padding-left:6.9rem;font-size:9.6rem;line-height:.83;font-weight:700;letter-spacing:-.055em;margin-top:0}
.brand h1 span{display:block}.brand h1 span+span{margin-left:-.055em}
.rt{position:absolute;inset:0}.rt-l{position:absolute;inset:0;width:100%;height:100%;overflow:visible}.rt-l path{fill:none;stroke:#fff;stroke-width:.125rem;stroke-opacity:.4;vector-effect:non-scaling-stroke}

.rt-l.full path{stroke-width:.25rem;stroke-opacity:1}.rt-w,.rt-w>div{position:absolute;inset:0}.rt-w{overflow:hidden;transform:translateX(-100%)}.rt-w>div{transform:translateX(100%)}
.ld{position:absolute;inset:0;z-index:50;pointer-events:auto;cursor:progress}.ld-a,.ld-b,.ld-t{position:absolute;inset:0}.ld-a,.ld-b{background:var(--red);will-change:transform}
.ld-s{position:absolute;left:var(--pad);bottom:var(--pad);display:flex;align-items:baseline;gap:1.4rem}.ld-s b{font-size:9.6rem;line-height:.74;letter-spacing:-.035em;min-width:1.05em}.ld-s span{font-size:1.5rem;letter-spacing:-.012em}

/* --- screens */
.scr{position:absolute;inset:0;pointer-events:auto;opacity:0;visibility:hidden;transition:opacity .28s,visibility 0s .28s}.scr.on{opacity:1;visibility:visible;transition:opacity .28s}
.menu .brand,.menu .best{text-shadow:0 0 .35em rgba(8,14,20,.22)}
.menu::before{content:"";position:absolute;inset:0;background:linear-gradient(178deg,rgba(9,16,24,.34),rgba(9,16,24,.06) 45%,rgba(9,16,24,.02) 52%,rgba(9,16,24,.42) 100%),linear-gradient(90deg,rgba(9,16,24,.34),rgba(9,16,24,0) 62%)}
.menu .rt-l path{stroke-opacity:1;stroke-width:.25rem}
.rt-z{position:absolute;transform:translate(0,-100%);padding:0 0 .7rem .75rem;white-space:nowrap;font-size:max(11px,.95rem);line-height:1.2;text-shadow:var(--sh)}.rt-z::before{content:"";position:absolute;left:0;bottom:0;width:.125rem;height:3.1em;background:#fff}
.rt-z b{display:block;letter-spacing:-.005em}.rt-z.first{padding-left:var(--pad)}.rt-z.first::before{display:none}
.list{display:flex;flex-direction:column;align-items:flex-start;gap:.15rem}
.it{position:relative;font-size:2.5rem!important;font-weight:700!important;letter-spacing:-.035em;line-height:1!important;padding:.5rem 1rem .62rem 0!important;transition:transform .32s cubic-bezier(.16,1,.3,1);text-shadow:var(--sh);outline:none;white-space:nowrap}
.it::before{content:"";position:absolute;z-index:-1;inset:0;background:var(--red);transform:scaleX(0);transform-origin:0 50%;transition:transform .32s cubic-bezier(.16,1,.3,1)}
.it:focus{transform:translateX(0);padding-left:0}.it>span{display:inline-block;transition:transform .32s cubic-bezier(.16,1,.3,1)}.it:focus>span{transform:translateX(.9rem)}.it:focus{text-shadow:none}.it:focus::before{transform:scaleX(1)}
.it::after{content:"";display:inline-block;width:1.2rem}.it{isolation:isolate}
.menu .list{position:absolute;left:var(--pad);bottom:calc(var(--pad) + 2.6rem)}
.foot{position:absolute;left:var(--pad);bottom:var(--pad);display:flex;gap:1.5rem;font-size:max(12px,.95rem);text-shadow:var(--sh);align-items:center}.foot span{display:flex;gap:.5rem;align-items:center}
.best{position:absolute;right:var(--pad);top:var(--pad);display:flex;gap:3rem;font-size:max(12px,1.0625rem)}.best b{display:block;font-size:2.9rem;letter-spacing:-.045em;line-height:1;margin-top:.15rem}

.key{display:inline-flex;align-items:center;justify-content:center;min-width:2em;height:2em;padding:0 .55em .06em;border-radius:.28em;background:#f7f6f2;color:var(--ink);font-weight:700;font-size:max(11px,.9rem);line-height:1;letter-spacing:-.01em;box-shadow:inset 0 -.17em 0 #c9c7bf,0 .12em .3em rgba(5,10,15,.4);text-shadow:none;white-space:nowrap}
.key.dn{box-shadow:inset 0 -.04em 0 #c9c7bf;transform:translateY(.1em)}

/* --- full-bleed sheets */
.sheet::before{content:"";position:absolute;inset:0;background:rgba(10,15,20,.8)}.sheet>*{position:relative}
.sheet{padding:var(--pad);display:grid;grid-template-columns:repeat(12,1fr);column-gap:1.5rem;grid-template-rows:auto 1fr auto;row-gap:2.2rem}
.sheet h2{grid-column:1/-1;font-size:5.6rem;line-height:.86;letter-spacing:-.055em;font-weight:700;margin:-.35rem 0 0 -.04em}
.sheet .ft{grid-column:1/-1;align-self:end;display:flex;align-items:center;gap:2rem}
.grp h3{font-size:1.35rem;letter-spacing:-.02em;line-height:1;border-top:.19rem solid #fff;padding:.75rem 0 1.15rem;font-weight:700}
.kr{display:grid;grid-template-columns:auto 1fr;gap:1.1rem;align-items:center;min-height:3.3rem;padding:.4rem 0;border-top:max(1px,.0625rem) solid rgba(255,255,255,.2);font-size:max(12px,1.0625rem);line-height:1.3}.kr:first-of-type{border-top:0}.kr .ks{display:flex;gap:.35rem;min-width:5.9rem}.kr .key{font-size:max(12px,1.1rem)}.kr small{display:block;font-size:max(11px,.93rem);font-weight:400;color:#cbd2d6}
.set{grid-column:1/span 8;align-self:start}.row{display:grid;grid-template-columns:16rem 1fr;align-items:center;min-height:4.3rem;border-top:max(1px,.0625rem) solid rgba(255,255,255,.26);position:relative}.row:first-child{border-top:.19rem solid #fff}.row label,.row .lb{font-size:1.35rem;font-weight:700;letter-spacing:-.02em}
.row:focus-within .lb{color:var(--yel)}
.seg{display:flex;gap:.3rem}.seg button{padding:.55rem 1rem .62rem!important;font-size:1.25rem;font-weight:700;letter-spacing:-.015em;outline:none;color:#cbd2d6}.seg button:hover{color:#fff}.seg button[aria-checked=true]{background:#fff;color:var(--ink)}.seg button:focus-visible{box-shadow:0 0 0 .19rem var(--yel)}
.rng{display:flex;align-items:center;gap:1.4rem}.rng output{font-size:1.35rem;font-weight:700;width:2.4em;text-align:right}
.rng input{appearance:none;-webkit-appearance:none;width:22rem;height:2.4rem;background:linear-gradient(#fff,#fff) 0 50%/calc(var(--v)*100%) .32rem no-repeat,linear-gradient(rgba(255,255,255,.32),rgba(255,255,255,.32)) 0 50%/100% .32rem no-repeat;outline:none;cursor:pointer}
.rng input::-webkit-slider-thumb{-webkit-appearance:none;width:.8rem;height:2rem;background:#fff;border:0;border-radius:0}.rng input::-moz-range-thumb{width:.8rem;height:2rem;background:#fff;border:0;border-radius:0}.rng input:focus::-webkit-slider-thumb{background:var(--yel)}.rng input:focus::-moz-range-thumb{background:var(--yel)}
.note{grid-column:1/span 8;font-size:1.0625rem;max-width:44em;color:#e4e8ea;min-height:3.2rem;display:flex;align-items:center;gap:1.4rem}
.btn{font-size:1.25rem!important;font-weight:700!important;letter-spacing:-.02em;padding:.7rem 1.2rem .8rem!important;background:var(--red)!important;outline:none;white-space:nowrap}.btn:focus-visible{box-shadow:0 0 0 .19rem var(--yel)}.btn.gh{background:none!important;box-shadow:inset 0 0 0 .125rem #fff}.btn.gh:focus{background:#fff!important;color:var(--ink)}
.pause .list{grid-column:1/span 5;align-self:start;gap:.3rem}.pause .list .it{font-size:3.1rem!important}
.pause .now{grid-column:8/-1;align-self:start}
dl.tb{display:grid;grid-template-columns:1fr auto;font-size:1.25rem;letter-spacing:-.012em}dl.tb>*{border-top:max(1px,.0625rem) solid rgba(255,255,255,.26);padding:.72rem 0 .78rem}.res dl.tb>*{padding:0;height:2.95rem;line-height:2.85rem}dl.tb>:nth-child(-n+2){border-top:.19rem solid #fff}dl.tb dd{font-weight:700;text-align:right}

/* --- results */
.res{row-gap:1.6rem;grid-template-rows:auto auto 1fr auto}.res .tot{grid-column:1/span 8}.res .tot p{font-size:1.5rem;letter-spacing:-.02em;font-weight:700}.res .tot .big{font-size:11.5rem;line-height:.84;letter-spacing:-.02em;font-weight:700;margin:.4rem 0 0 -.05em}
.res .medal{grid-column:9/-1;justify-self:end;display:flex;gap:1.5rem;align-items:center;text-align:right}.res .medal b{display:block;font-size:2.9rem;letter-spacing:-.045em;line-height:1}.disc{width:9.5rem;height:9.5rem;flex:none}
.res .cats{grid-column:1/span 7}.res .facts{grid-column:9/-1}.cat{display:grid;grid-template-columns:11.5rem 1fr 7rem;align-items:center;border-top:max(1px,.0625rem) solid rgba(255,255,255,.26);height:2.95rem;font-size:1.25rem;letter-spacing:-.012em}.cat:first-child{border-top:.19rem solid #fff}.cat b{text-align:right}.cat i{height:.62rem;background:#fff;transform-origin:0 50%;display:block}.cat.bonus i{background:var(--yel)}
.newb{display:inline-block;background:var(--yel);color:var(--ink);font-weight:700;font-size:1.25rem;letter-spacing:-.02em;padding:.3rem .65rem .36rem;margin-left:1.2rem}
.res .ft .btn{min-width:11rem;text-align:center}

/* --- HUD */
.hud{position:absolute;inset:0;opacity:0;transition:opacity .5s;text-shadow:var(--sh)}.hud.on{opacity:1}
.hud::before{content:"";position:absolute;inset:0;background:radial-gradient(62rem 30rem at 0 0,rgba(9,16,24,0.325) 0%,rgba(9,16,24,0.305) 15%,rgba(9,16,24,0.255) 30%,rgba(9,16,24,0.187) 45%,rgba(9,16,24,0.114) 60%,rgba(9,16,24,0.051) 75%,rgba(9,16,24,0.009) 90%,rgba(9,16,24,0.000) 100%),radial-gradient(60rem 30rem at 100% 0,rgba(9,16,24,0.325) 0%,rgba(9,16,24,0.305) 15%,rgba(9,16,24,0.255) 30%,rgba(9,16,24,0.187) 45%,rgba(9,16,24,0.114) 60%,rgba(9,16,24,0.051) 75%,rgba(9,16,24,0.009) 90%,rgba(9,16,24,0.000) 100%),radial-gradient(56rem 32rem at 100% 100%,rgba(9,16,24,0.348) 0%,rgba(9,16,24,0.327) 15%,rgba(9,16,24,0.273) 30%,rgba(9,16,24,0.200) 45%,rgba(9,16,24,0.122) 60%,rgba(9,16,24,0.055) 75%,rgba(9,16,24,0.010) 90%,rgba(9,16,24,0.000) 100%),radial-gradient(56rem 38rem at 0 100%,rgba(9,16,24,0.325) 0%,rgba(9,16,24,0.305) 15%,rgba(9,16,24,0.255) 30%,rgba(9,16,24,0.187) 45%,rgba(9,16,24,0.114) 60%,rgba(9,16,24,0.051) 75%,rgba(9,16,24,0.009) 90%,rgba(9,16,24,0.000) 100%)}
.hud>div{position:absolute;contain:layout style}
.odo{display:inline-flex;line-height:1;font-variant-numeric:tabular-nums}.odo-c{display:inline-block;height:1em;overflow:hidden;margin:0 -.05em;padding:0 .05em;clip-path:inset(0 -.2em)}.odo-c>span{display:block;will-change:transform}.odo i{display:block;font-style:normal;height:1em;line-height:1}.odo-s{margin:0 -.03em}
.score{left:var(--pad);top:var(--pad);width:34rem;height:9rem}.score .lab{font-size:max(12px,1.0625rem);line-height:1;display:flex;gap:1.6rem}.score .odo{font-size:4.6rem;font-weight:700;letter-spacing:-.012em;margin:.45rem 0 0 -.02em}
.score .add{position:absolute;left:0;top:6.4rem;font-size:1.9rem;font-weight:700;letter-spacing:-.03em;opacity:0;color:var(--yel)}
.elev{right:var(--pad);top:var(--pad);width:21rem;height:11rem}.elev .gx{position:absolute;inset:0 0 auto 0;height:5.4rem}.elev svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 0 3px rgba(8,14,20,.45))}.elev path{fill:none;stroke:#fff;stroke-width:.125rem;stroke-opacity:.7;vector-effect:non-scaling-stroke}.elev .dn path{stroke-width:.25rem;stroke-opacity:1}.elev .w,.elev .w>div{position:absolute;inset:-6px 0;overflow:hidden}.elev .w>div{overflow:visible;inset:0}.elev .w svg{inset:6px 0;height:calc(100% - 12px)}
.elev .tick{position:absolute;width:.1rem;height:.55rem;background:#fff;opacity:.85}.elev .mk{position:absolute;left:0;top:0;width:1rem;height:1rem;margin:-.5rem;border-radius:50%;background:var(--red);box-shadow:0 0 0 2.5px #fff,0 1px 6px rgba(0,0,0,.5)}
.elev .nums{position:absolute;left:0;right:0;top:6.3rem;display:flex;justify-content:space-between;align-items:baseline;font-size:max(12px,1.0625rem)}.elev .nums b{font-size:1.9rem;letter-spacing:-.035em;line-height:1}
.spd{right:var(--pad);bottom:var(--pad);width:21rem;height:9.6rem}.spd .n{position:absolute;right:4.4rem;bottom:1.25rem;font-size:8.8rem;line-height:.76;font-weight:700;letter-spacing:-.04em;text-align:right}.spd .k{position:absolute;right:0;bottom:1.25rem;font-size:1.35rem;font-weight:700;letter-spacing:-.02em;line-height:1;width:3.6rem}
.bar{position:absolute;left:0;right:0;bottom:0;height:.32rem;background:rgba(255,255,255,.36);overflow:hidden}.bar i{position:absolute;inset:0;background:#fff;transform:scaleX(0);transform-origin:0 50%;will-change:transform}.bar i.hot{background:var(--red);opacity:0;transition:opacity .25s}.bar i.hot.on{opacity:1}
.combo{left:var(--pad);bottom:var(--pad);width:25rem;height:24rem;opacity:0}.combo.on{opacity:1}.combo ul{position:absolute;left:0;right:0;bottom:7.2rem;list-style:none;padding:0;display:flex;flex-direction:column;justify-content:flex-end}.combo li{display:flex;justify-content:space-between;font-size:1.35rem;letter-spacing:-.02em;line-height:1.95rem;font-weight:700}.combo li span{font-weight:500}
.combo .pot{position:absolute;left:0;right:0;bottom:1.25rem;display:flex;align-items:flex-end;justify-content:space-between;font-weight:700;line-height:.76}.combo .pot b{font-size:4rem;letter-spacing:-.035em}.combo .pot em{font-style:normal;font-size:5.6rem;letter-spacing:-.06em;transform-origin:100% 100%}.combo .pot em small{font-size:.62em;margin-right:.05em}
.combo.lost{color:#fff}.combo .strike{position:absolute;left:0;right:0;bottom:2.6rem;height:.5rem;background:var(--red);transform:scaleX(0);transform-origin:0 50%}
.sign{left:50%;top:var(--pad);width:21rem;height:4.4rem;margin-left:-10.5rem;opacity:0;text-shadow:none;color:var(--ink)}.sign .pl{position:absolute;inset:0;background:#fff}.sign .r{clip-path:polygon(0 0,calc(100% - 1.7rem) 0,100% 50%,calc(100% - 1.7rem) 100%,0 100%)}.sign .l{clip-path:polygon(1.7rem 0,100% 0,100% 100%,1.7rem 100%,0 50%)}.sign .hard{background:var(--yel)}
.sign svg{position:absolute;top:.35rem;width:3.7rem;height:3.7rem;fill:none;stroke:var(--ink);stroke-width:4.4;stroke-linejoin:round}.sign svg path+path{fill:var(--ink);stroke:none}.sign b{position:absolute;top:.82rem;font-size:1.5rem;letter-spacing:-.03em;line-height:1;white-space:nowrap}.sign span{position:absolute;top:2.5rem;font-size:1.0625rem;line-height:1.1;white-space:nowrap}
.sign .r svg{right:1.8rem}.sign .r b,.sign .r span{left:1.1rem}.sign .l svg{left:1.8rem}.sign .l b,.sign .l span{left:6.2rem}
.cscore{left:50%;top:calc(var(--pad) + 5.2rem);width:30rem;margin-left:-15rem;text-align:center;font-size:1.6rem;font-weight:700;letter-spacing:-.03em;opacity:0}.cscore em{font-style:normal;color:var(--yel);margin-left:.5em}
.call{left:50%;top:25.5%;width:80rem;margin-left:-40rem;text-align:center;height:10rem;opacity:0}.call .t{font-size:6.2rem;font-weight:700;letter-spacing:-.055em;line-height:.95;white-space:nowrap;display:block}.call .t i{display:inline-block;font-style:normal;white-space:pre;will-change:transform}.call .s{display:inline-flex;align-items:center;gap:.8rem;font-size:1.75rem;font-weight:700;letter-spacing:-.03em;margin-top:.65rem;line-height:1}.call .q{padding:.24rem .55rem .32rem;background:#fff;color:var(--ink);text-shadow:none}.call .q.perfect{background:var(--yel)}.call .q.sketchy{background:var(--red);color:#fff}
.nm{top:54%;width:22rem;height:6rem;opacity:0}.nm.L{left:27%}.nm.R{right:27%;text-align:right}.nm b{display:block;font-size:2.7rem;letter-spacing:-.045em;line-height:1}.nm span{font-size:1.5rem;font-weight:700;letter-spacing:-.02em;color:var(--yel);display:block;margin-top:.25rem}
.warn{left:0;top:0;opacity:0;transition:opacity .12s;text-shadow:none}.warn.on{opacity:1}.warn>div{position:absolute;transform:translate(-50%,-100%);background:var(--red);font-weight:700;font-size:1.25rem;letter-spacing:-.02em;line-height:1;padding:.42rem .65rem .5rem;white-space:nowrap}.warn>div::after{content:"";position:absolute;left:50%;top:calc(100% - 1px);margin-left:-.6rem;border:.6rem solid transparent;border-top-color:var(--red);border-bottom:0}
.wrong{left:var(--pad);top:calc(var(--pad) + 9.4rem);opacity:0;transform:translateX(-.8rem);transition:opacity .22s,transform .3s cubic-bezier(.16,1,.3,1);text-shadow:none;background:var(--red);font-weight:700;font-size:1.25rem;letter-spacing:-.02em;line-height:1;padding:.42rem .65rem .5rem}.wrong.on{opacity:1;transform:none}
.bal{left:50%;bottom:16.5%;width:20rem;height:6rem;margin-left:-10rem;opacity:0;transition:opacity .2s}.bal.on{opacity:1}.bal svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;fill:none;stroke:#fff;filter:drop-shadow(0 0 4px rgba(8,14,20,.5))}.bal .nd{position:absolute;left:50%;bottom:-14rem;width:.42rem;height:19.3rem;margin-left:-.21rem;transform-origin:50% 100%}.bal .nd::before{content:"";position:absolute;top:0;left:0;width:100%;height:2.5rem;background:var(--yel);box-shadow:0 0 0 2px var(--ink)}.bal.bad .nd::before{background:var(--red);box-shadow:0 0 0 2px #fff}
.pop{left:50%;bottom:12.5%;width:15rem;margin-left:-7.5rem;height:.32rem;opacity:0;transition:opacity .15s;background:rgba(255,255,255,.4)}.pop.on{opacity:1}.pop i{position:absolute;inset:0;background:#fff;transform:scaleX(0)}.pop.full i{background:var(--yel)}
.hint{left:50%;bottom:6.2%;width:60rem;margin-left:-30rem;display:flex;justify-content:center;align-items:center;gap:.8rem;font-size:1.5rem;font-weight:700;letter-spacing:-.02em;opacity:0}.hint .key{font-size:1.25rem}.hint span{display:inline-flex;gap:.3rem}
.zone{left:var(--pad);top:39.5%;width:70rem;opacity:0}.zone .nw{overflow:hidden;padding:.08em .1em .14em 0;margin-bottom:-.1em;font-size:6.6rem;line-height:1;letter-spacing:-.06em;font-weight:700;white-space:nowrap}.zone .nw>span{display:inline-block}.zone .al{display:inline-block;background:var(--yel);color:var(--ink);text-shadow:none;font-weight:700;font-size:1.9rem;letter-spacing:-.03em;line-height:1;padding:.42rem 1.9rem .52rem .7rem;clip-path:polygon(0 0,calc(100% - 1.1rem) 0,100% 50%,calc(100% - 1.1rem) 100%,0 100%)}
.cd{position:absolute;inset:0;display:grid;place-items:center;font-size:30rem;font-weight:700;letter-spacing:-.07em;line-height:.8;opacity:0;text-shadow:0 0 .16em rgba(8,14,20,.4)}.cd.go{font-size:25rem}
.call,.zone,.nm,.cscore,.bal{text-shadow:0 0 .3em rgba(8,14,20,.5),0 .02em .07em rgba(8,14,20,.6)}
.call::before,.zone::before,.nm::before,.cscore::before,.bal::before,.hint::before{content:"";position:absolute;z-index:-1;background:radial-gradient(closest-side,rgba(9,16,24,.46),rgba(9,16,24,.36) 35%,rgba(9,16,24,.14) 68%,transparent)}
.call::before{inset:-5rem 14rem -4rem}.zone::before{left:-14rem;width:64rem;top:-6rem;height:22rem}.nm::before{inset:-4rem -6rem}.cscore::before{inset:-2.4rem 0}.bal::before{inset:-3rem -5rem}.hint::before{inset:-2.6rem 13rem}.bal::before,.hint::before{opacity:.55}.zone::before{opacity:.7}
.bal .bl{position:absolute;top:4.6rem;left:-1.1rem;font-size:1.25rem;line-height:1}.bal .bl.rr{left:auto;right:-1.1rem}.call .t.long{font-size:4.4rem;padding-top:1.4rem}
.flash{position:absolute;inset:0;background:#0b0f14;opacity:0}.fps{position:absolute;left:50%;bottom:.6rem;transform:translateX(-50%);font-size:12px;font-weight:700;text-shadow:var(--sh)}
@media (max-height:640px),(max-width:1100px){.sheet{row-gap:1.2rem}.kr{min-height:2.7rem;padding:.2rem 0}}
@media (max-width:760px){.brand h1{font-size:15vw;padding-left:0;padding-top:6.4rem}.best{display:none}.rt-z:not(.first){display:none}.foot{display:none}.sheet{display:block;overflow:auto}.sheet>*{margin-bottom:1.4rem}.sheet h2{font-size:4rem}.row{grid-template-columns:9rem 1fr}.rng input{width:9rem}.elev{width:13rem}.combo{width:17rem}.spd .n{font-size:6rem}.sign{top:calc(var(--pad) + 9.5rem)}.cscore{top:calc(var(--pad) + 14.6rem)}.call .t{font-size:3.4rem}.zone .nw{font-size:4rem}.res .tot .big{font-size:6.4rem}.seg button{padding:.5rem .5rem!important}}
@media (prefers-reduced-motion:reduce){#ui *,#ui *::before{transition-duration:.01s!important}}
`;
