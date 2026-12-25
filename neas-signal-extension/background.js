import { calculateSignal } from './signal-engine.js';
const ALLOWED=new Set(['BTCUSDT','ETHUSDT','BNBUSDT','SOLUSDT','XRPUSDT','DOGEUSDT','ADAUSDT','LTCUSDT','LINKUSDT','AVAXUSDT']);
const feeds=new Map();
const INTERVALS=new Set(['1m','5m','15m']);
function send(tabId,data){chrome.tabs.sendMessage(tabId,{type:'NEAS_DATA',...data}).catch(()=>{});}
function alertSignal(tabId,symbol,result,state){if(!['BUY','SELL'].includes(result.signal)||state.lastAlert===result.signal+'|'+result.candleTime)return;state.lastAlert=result.signal+'|'+result.candleTime;chrome.notifications.create('neas-'+tabId+'-'+Date.now(),{type:'basic',iconUrl:chrome.runtime.getURL('icon.png'),title:'NEAS '+result.signal+' signal',message:symbol+' · '+result.reason,priority:2});}
async function watch(tabId,symbol,interval){
 feeds.get(tabId)?.ws?.close();feeds.delete(tabId);
 if(!ALLOWED.has(symbol)||!INTERVALS.has(interval)){send(tabId,{status:'blocked',signal:'WAIT',reason:'Unsupported symbol or interval. OTC, forex and synthetic broker prices cannot be validated by this public exchange feed.'});return;}
 const state={ws:null,candles:[],lastAlert:null};feeds.set(tabId,state);
 send(tabId,{status:'loading',symbol,source:'Binance Spot public feed',signal:'WAIT',reason:'Loading historical closed candles before signal calculation.'});
 try{
  const u='https://api.binance.com/api/v3/klines?symbol='+symbol+'&interval='+interval+'&limit=200';
  const response=await fetch(u,{cache:'no-store'});if(!response.ok)throw new Error('Historical candle request failed: HTTP '+response.status);
  const rows=await response.json();if(!Array.isArray(rows)||rows.length<30)throw new Error('Insufficient historical candles.');
  state.candles=rows.filter(k=>Number(k[6])<Date.now()).map(k=>({openTime:k[0],open:+k[1],high:+k[2],low:+k[3],close:+k[4],closed:true})).filter(c=>Number.isFinite(c.close));
  if(feeds.get(tabId)!==state)return;
  const initial=calculateSignal(state.candles);send(tabId,{status:'connected',symbol,source:'Binance Spot public feed · historical + live',price:state.candles.at(-1)?.close,...initial,reason:'Historical seed loaded. '+initial.reason});
  const ws=new WebSocket('wss://stream.binance.com:9443/ws/'+symbol.toLowerCase()+'@kline_'+interval);state.ws=ws;
  ws.onmessage=e=>{try{const k=JSON.parse(e.data).k;if(!k)return;const c={openTime:k.t,open:+k.o,high:+k.h,low:+k.l,close:+k.c,closed:!!k.x};const i=state.candles.findIndex(x=>x.openTime===c.openTime);if(i<0)state.candles.push(c);else state.candles[i]=c;state.candles=state.candles.slice(-200);
   if(!c.closed){send(tabId,{status:'connected',symbol,source:'Binance Spot public feed · live',price:c.close,signal:'WAIT',reason:'Current candle is forming; signal waits for candle close.'});return;}
   const result=calculateSignal(state.candles);send(tabId,{status:'connected',symbol,source:'Binance Spot public feed · live',price:c.close,...result});alertSignal(tabId,symbol,result,state);
  }catch{send(tabId,{status:'error',signal:'WAIT',reason:'Invalid market message; signal cleared.'});}};
  ws.onerror=()=>send(tabId,{status:'error',signal:'WAIT',reason:'Live market feed failed; signal cleared.'});
  ws.onclose=()=>{if(feeds.get(tabId)===state)send(tabId,{status:'disconnected',signal:'WAIT',reason:'Feed disconnected; previous signal cleared.'});};
 }catch(e){if(feeds.get(tabId)===state){send(tabId,{status:'error',signal:'WAIT',reason:String(e.message||e)});feeds.delete(tabId);}}
}
chrome.runtime.onMessage.addListener((m,s)=>{const id=s.tab?.id;if(id==null)return;if(m?.type==='NEAS_WATCH')watch(id,m.symbol,m.interval||'1m');if(m?.type==='NEAS_STOP'){feeds.get(id)?.ws?.close();feeds.delete(id);send(id,{status:'stopped',signal:'WAIT',reason:'Feed stopped; previous signal cleared.'});}});
chrome.tabs.onRemoved.addListener(id=>{feeds.get(id)?.ws?.close();feeds.delete(id);});