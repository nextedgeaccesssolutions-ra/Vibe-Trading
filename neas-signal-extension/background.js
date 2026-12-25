import { calculateSignal } from './signal-engine.js';
const ALLOWED=new Set(['BTCUSDT','ETHUSDT','BNBUSDT','SOLUSDT','XRPUSDT','DOGEUSDT','ADAUSDT','LTCUSDT','LINKUSDT','AVAXUSDT']);
const INTERVALS=new Set(['1m','5m','15m']);
const feeds=new Map();
function send(tabId,data){chrome.tabs.sendMessage(tabId,{type:'NEAS_DATA',...data}).catch(()=>{});}
function alertSignal(tabId,symbol,result,state,source){if(!['BUY','SELL'].includes(result.signal)||state.lastAlert===result.signal+'|'+result.candleTime)return;state.lastAlert=result.signal+'|'+result.candleTime;chrome.notifications.create('neas-'+tabId+'-'+Date.now(),{type:'basic',iconUrl:chrome.runtime.getURL('icon.png'),title:'NEAS '+result.signal+' · '+source,message:symbol+' · '+result.reason,priority:2});}
function stop(tabId){const s=feeds.get(tabId);if(s?.ws)s.ws.close();if(s?.abort)s.abort.abort();feeds.delete(tabId);send(tabId,{status:'stopped',signal:'WAIT',reason:'Feed stopped; previous signal cleared.'});}
async function cryptoWatch(tabId,symbol,interval){
 if(!ALLOWED.has(symbol)||!INTERVALS.has(interval))throw new Error('Unsupported crypto symbol or timeframe.');
 const state={candles:[],lastAlert:null};feeds.set(tabId,state);
 const response=await fetch('https://api.binance.com/api/v3/klines?symbol='+symbol+'&interval='+interval+'&limit=200');if(!response.ok)throw new Error('Binance history HTTP '+response.status);
 const rows=await response.json();state.candles=rows.filter(k=>Number(k[6])<Date.now()).map(k=>({openTime:k[0],open:+k[1],high:+k[2],low:+k[3],close:+k[4],closed:true}));
 const init=calculateSignal(state.candles);send(tabId,{status:'connected',symbol,source:'CRYPTO SPOT · BINANCE',price:state.candles.at(-1)?.close,...init});
 const ws=new WebSocket('wss://stream.binance.com:9443/ws/'+symbol.toLowerCase()+'@kline_'+interval);state.ws=ws;
 ws.onmessage=e=>{try{const k=JSON.parse(e.data).k,c={openTime:k.t,open:+k.o,high:+k.h,low:+k.l,close:+k.c,closed:!!k.x};const i=state.candles.findIndex(x=>x.openTime===c.openTime);if(i<0)state.candles.push(c);else state.candles[i]=c;state.candles=state.candles.slice(-200);if(!c.closed){send(tabId,{status:'connected',symbol,source:'CRYPTO SPOT · BINANCE',price:c.close,signal:'WAIT',reason:'Current candle is forming; wait for candle close.'});return;}const r=calculateSignal(state.candles);send(tabId,{status:'connected',symbol,source:'CRYPTO SPOT · BINANCE',price:c.close,...r});alertSignal(tabId,symbol,r,state,'CRYPTO SPOT');}catch{send(tabId,{status:'error',signal:'WAIT',reason:'Invalid crypto feed message.'});}};
 ws.onerror=()=>send(tabId,{status:'error',signal:'WAIT',reason:'Binance WebSocket error.'});ws.onclose=()=>{if(feeds.get(tabId)===state)send(tabId,{status:'disconnected',signal:'WAIT',reason:'Crypto feed disconnected.'});};
}
async function otcWatch(tabId,symbol,interval){
 if(!/^[A-Z0-9#]+_otc$/.test(symbol)||!INTERVALS.has(interval))throw new Error('Enter an exact OTC catalogue symbol, for example EURUSD_otc.');
 const tf=interval==='1m'?60:interval==='5m'?300:900;
 const state={candles:[],lastAlert:null,abort:new AbortController()};feeds.set(tabId,state);
 const base='http://127.0.0.1:8765';
 send(tabId,{status:'loading',signal:'WAIT',source:'INDEPENDENT OTC DATA · OTCHARTS',reason:'Connecting to local secure gateway. Independent third-party data; not Pocket Option-authorized.'});
 const h=await fetch(base+'/otc/candles?symbol='+encodeURIComponent(symbol)+'&tf='+tf+'&limit=200',{signal:state.abort.signal});if(!h.ok)throw new Error('OTC gateway history HTTP '+h.status);
 const j=await h.json();if(!Array.isArray(j.candles)||j.candles.length<30)throw new Error('Insufficient OTC historical candles.');
 state.candles=j.candles.map(c=>({openTime:Number(c.time)*1000,open:+c.open,high:+c.high,low:+c.low,close:+c.close,closed:true})).filter(c=>Number.isFinite(c.close));
 const initial=calculateSignal(state.candles);send(tabId,{status:'connected',symbol,source:'INDEPENDENT OTC DATA · OTCHARTS (NOT BROKER-AUTHORIZED)',price:state.candles.at(-1)?.close,...initial,reason:'Independent OTC history loaded. Not broker-authorized. '+initial.reason});
 const res=await fetch(base+'/otc/stream?symbol='+encodeURIComponent(symbol),{signal:state.abort.signal});if(!res.ok||!res.body)throw new Error('OTC stream HTTP '+res.status);
 const reader=res.body.getReader(),decoder=new TextDecoder();let buf='';
 while(feeds.get(tabId)===state){const {value,done}=await reader.read();if(done)break;buf+=decoder.decode(value,{stream:true});let parts=buf.split('\n\n');buf=parts.pop();for(const part of parts){const line=part.split('\n').find(x=>x.startsWith('data:'));if(!line)continue;try{const tick=JSON.parse(line.slice(5).trim()),price=Number(tick.price??tick.close),time=Number(tick.time??tick.timestamp);if(!Number.isFinite(price)||!Number.isFinite(time))continue;const ms=time<1e12?time*1000:time,bucket=Math.floor(ms/(tf*1000))*tf*1000;let c=state.candles.at(-1);if(!c||c.openTime!==bucket){if(c){c.closed=true;const r=calculateSignal(state.candles);send(tabId,{status:'connected',symbol,source:'INDEPENDENT OTC DATA · OTCHARTS (NOT BROKER-AUTHORIZED)',price:c.close,...r,reason:'Independent OTC candle closed. '+r.reason});alertSignal(tabId,symbol,r,state,'INDEPENDENT OTC');}c={openTime:bucket,open:price,high:price,low:price,close:price,closed:false};state.candles.push(c);}else{c.high=Math.max(c.high,price);c.low=Math.min(c.low,price);c.close=price;}state.candles=state.candles.slice(-200);send(tabId,{status:'connected',symbol,source:'INDEPENDENT OTC DATA · OTCHARTS (NOT BROKER-AUTHORIZED)',price,signal:'WAIT',reason:'Independent OTC live tick received; current candle is forming.'});}catch{send(tabId,{status:'error',signal:'WAIT',reason:'Unrecognized OTC stream payload; signal withheld.'});}}}
 if(feeds.get(tabId)===state)send(tabId,{status:'disconnected',signal:'WAIT',reason:'Independent OTC stream ended; signal cleared.'});
}
chrome.runtime.onMessage.addListener((m,s)=>{const id=s.tab?.id;if(id==null)return;if(m?.type==='NEAS_STOP'){stop(id);return;}if(m?.type==='NEAS_WATCH'){stop(id);const feed=m.feed||'crypto',symbol=String(m.symbol||'').toUpperCase(),interval=m.interval||'1m';send(id,{status:'loading',signal:'WAIT',reason:'Connecting '+feed+' feed…'});(async()=>{try{if(feed==='otc')await otcWatch(id,symbol,interval);else await cryptoWatch(id,symbol,interval);}catch(e){send(id,{status:'error',signal:'WAIT',reason:String(e.message||e)});}})();}});
chrome.tabs.onRemoved.addListener(stop);