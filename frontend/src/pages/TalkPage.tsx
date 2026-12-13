import { ConnectorActionReview } from '@/components/ConnectedAppsPanel';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDoveCompanion } from '@/context/DoveCompanionContext';
import { useDoveConversation } from '@/context/DoveConversationContext';
import { DoveFace } from '@/components/dove/DoveFace';
import '@/styles/dove-conversation.css';

function MicIcon({off=false}:{off?:boolean}) {return <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>{off&&<path d="M3 3l18 18"/>}</svg>;}
export default function TalkPage() {
  const dove=useDoveCompanion(), c=useDoveConversation();
  const navigate=useNavigate(), location=useLocation();
  const [settings,setSettings]=useState(false),[transcript,setTranscript]=useState(false);
  const bottom=useRef<HTMLDivElement>(null), textarea=useRef<HTMLTextAreaElement>(null), options=useRef<HTMLElement>(null), closeButton=useRef<HTMLButtonElement>(null);
  const [viewport,setViewport]=useState<{height:number;top:number}|null>(null);
  useEffect(()=>{const v=window.visualViewport;if(!v)return;const update=()=>setViewport({height:v.height,top:v.offsetTop});update();v.addEventListener('resize',update);v.addEventListener('scroll',update);return()=>{v.removeEventListener('resize',update);v.removeEventListener('scroll',update);};},[]);
  const latest=c.messages.at(-1);
  const listening=c.input==='listening', requesting=c.input==='requesting', transcribing=c.input==='transcribing';
  const title=listening?"I'm listening.":requesting?'Make yourself heard.':transcribing?'Got it. One moment…':c.busy?'Let me think…':dove.playing?"Here's what I think.":dove.loading?'One moment…':"What’s on your mind?";
  const label=listening?'Listening':requesting?'Opening microphone':transcribing?'Turning speech into words':c.busy?'Thinking':dove.playing?'Speaking':dove.loading?'Getting ready':'Here with you';
  function close(){c.exit();const from=(location.state as {doveFrom?:string}|null)?.doveFrom;navigate(from&&from.startsWith('/')&&!from.startsWith('//')&&from!=='/talk'?from:'/today',{replace:true});}
  useEffect(()=>{c.enter();closeButton.current?.focus();return()=>c.exit();},[]);
  useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth',block:'nearest'});},[c.messages.length,c.busy]);
  useEffect(()=>{if(c.mode==='text')textarea.current?.focus();},[c.mode]);
  useEffect(()=>{
    const previous=document.body.style.overflow;document.body.style.overflow='hidden';
    return()=>{document.body.style.overflow=previous;};
  },[]);
  useEffect(()=>{
    if(!settings)return;
    const previous=document.activeElement as HTMLElement|null;
    options.current?.querySelector<HTMLElement>('button')?.focus();
    const trap=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){setSettings(false);return;}
      if(e.key!=='Tab')return;
      const nodes=options.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href]');if(!nodes?.length)return;
      const first=nodes[0],last=nodes[nodes.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    };
    document.addEventListener('keydown',trap);return()=>{document.removeEventListener('keydown',trap);previous?.focus();};
  },[settings]);
  function microphone(){
    if(listening||requesting||transcribing)return;
    c.stop();c.switchVoice();
  }
  return <section className="dove-conversation" style={viewport?{height:viewport.height,top:viewport.top}:undefined} aria-label="Full-screen Dove conversation" data-testid="dove-fullscreen">
    <header className="dove-conversation-header">
      <button ref={closeButton} type="button" onClick={close} aria-label="Close Dove" className="dove-icon-button"><span aria-hidden="true">↙</span></button>
      <div className="dove-conversation-brand"><strong>Dove</strong><span>Your space to talk.</span></div>
      <button type="button" onClick={()=>{c.stopMic();setSettings(true);}} aria-label="Conversation settings" className="dove-icon-button"><span aria-hidden="true">•••</span></button>
    </header>
    <div className={`dove-conversation-main ${c.mode==='text'?'is-text':''}`}>
      {c.mode==='voice'&&<>
        <div className={`dove-voice-stage ${transcript?'with-transcript':''}`}>
          <span className={`dove-presence-label ${listening?'is-listening':''}`} role="status"><i/>{label}</span>
          <div className="dove-conversation-face" data-testid="fullscreen-dove-face" data-speaking={!!dove.frame?.speaking} data-mouth={dove.frame?.mouth.openness??0}>
            <DoveFace backgroundColor="transparent" mood={listening?'curious':dove.mood} performance={dove.frame} size={260} loadFonts={false} style={{width:'100%',height:'100%',borderRadius:'30%'}}/>
          </div>
          <h1>{title}</h1>
          <p className="dove-voice-subtitle">{listening?'Say what is on your mind.':requesting?'Allow microphone access to speak, or type below.':c.partial||'No perfect words needed.'}</p>
        </div>
        {c.partial&&<p className="dove-heard" aria-live="polite">“{c.partial}”</p>}
        {!transcript&&latest&&<div className="dove-latest" aria-live="polite"><span>{latest.role==='user'?'You':'Dove'}</span><p>{latest.content}</p></div>}
      </>}
      {(c.mode==='text'||transcript)&&<section className="dove-message-list" aria-label="Conversation messages" aria-live="polite">
        {c.mode==='text'&&<div className="dove-text-heading"><div className="dove-small-face"><DoveFace backgroundColor="transparent" mood={dove.mood} performance={dove.frame} size={58} loadFonts={false}/></div><div><h1>Just us. No rush.</h1><p>Type it out. I am right here.</p></div></div>}
        {!c.messages.length&&<p className="dove-empty">An idea, a problem, or a gloriously unproductive thought. Start anywhere.</p>}
        {c.messages.map((m,i)=><article key={i} className={`dove-message ${m.role}`}><span>{m.role==='user'?'You':'Dove'}</span><p>{m.content}</p></article>)}
        {c.busy&&<p className="dove-thinking" role="status">Dove is thinking…</p>}
        <div ref={bottom}/>
      </section>}
    </div>
    <footer className="dove-conversation-footer">
      <ConnectorActionReview refreshKey={c.messages.length + (c.busy ? 0 : 1)} />
      <div className="dove-notice-slot">
      {c.interruption&&<p className="dove-conversation-notice" role="status">{c.interruption}</p>}
      {(c.micIssue||c.error)&&<p className="dove-conversation-notice" role="alert">{c.micIssue||c.error}</p>}
      {c.mode==='voice'&&(dove.deviceReady||dove.needsPlaybackTap)&&<div className="dove-conversation-notice"><p>{dove.deviceReady?'I could not play that reply. You can use your phone’s voice instead.':'Tap Listen to hear my reply.'}</p><button type="button" className="dove-quiet-button" onClick={()=>{c.stopMic();if(dove.deviceReady)dove.phoneVoice();else dove.replay();}}>Listen</button></div>}
      {c.reply?.actions.length?<p className="dove-actions">{c.reply.actions.map(a=>a.summary).join(' · ')}</p>:null}
      </div>
      {c.mode==='text'?<>
        {!!c.reply?.quick_replies.length&&<div className="dove-suggestions">{c.reply.quick_replies.map(q=><button key={q} type="button" disabled={c.busy} onClick={()=>void c.send(q)}>{q}</button>)}</div>}
        <form className="dove-compose" onSubmit={e=>{e.preventDefault();void c.send();}}><label><span className="sr-only">Message Dove</span><textarea ref={textarea} rows={2} maxLength={2000} value={c.draft} onChange={e=>c.setDraft(e.target.value)} placeholder="What’s on your mind?" onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void c.send();}}}/></label>{c.busy?<button type="button" aria-label="Stop reply" onClick={c.stop}>■</button>:<button type="submit" aria-label="Send message" disabled={!c.draft.trim()}>↑</button>}</form>
        <button type="button" onClick={c.switchVoice} disabled={c.busy} className="dove-mode-switch"><MicIcon/> Talk instead</button>
      </>:<>
        <div className="dove-voice-actions"><button type="button" data-testid="dove-speak" aria-label="Speak to Dove" aria-pressed={listening} aria-busy={requesting||transcribing} onClick={microphone} className={`dove-mic-button ${listening?'is-listening':''}`}><MicIcon/></button></div>
        <p className="dove-mic-hint">{listening?'Listening · speak naturally':requesting?'Waiting for microphone permission':transcribing?'Getting your message ready':dove.playing?'Tap to interrupt and speak':'Tap the microphone to speak'}</p>
        <div className="dove-bottom-actions">{listening&&<button type="button" onClick={c.finish} className="dove-mode-switch">Done speaking</button>}{(requesting||transcribing)&&<button type="button" onClick={c.stopMic} className="dove-mode-switch">Cancel microphone</button>}<button type="button" onClick={c.switchText} className="dove-mode-switch"><span aria-hidden="true">⌨</span> Type instead</button>{!!c.messages.length&&<button type="button" onClick={()=>setTranscript(v=>!v)} className="dove-mode-switch">{transcript?'Hide conversation':'View conversation'}</button>}{(dove.playing||dove.loading||c.busy)&&<button type="button" onClick={c.stop} className="dove-mode-switch">Stop</button>}</div>
        {!c.messages.length&&<p className="dove-privacy">Only listening while this screen says Listening. Your browser or transcription service may process your speech.</p>}
      </>}
    </footer>
    {settings&&<div className="dove-settings-backdrop" onClick={()=>setSettings(false)}><section ref={options} role="dialog" aria-modal="true" aria-labelledby="dove-settings-title" className="dove-settings" onClick={e=>e.stopPropagation()}>
      <header><h2 id="dove-settings-title">Make yourself comfortable.</h2><button type="button" onClick={()=>setSettings(false)} aria-label="Close conversation settings" className="dove-icon-button">×</button></header>
      <p>How would you like Dove to sound?</p><div className="dove-voice-choice">{(['male','female']as const).map(g=><button type="button" key={g} aria-pressed={dove.gender===g} onClick={()=>dove.setGender(g)}>{g==='male'?'Male voice':'Female voice'}</button>)}</div>
      <button type="button" className="dove-settings-row" onClick={dove.enabled?dove.mute:dove.enable}>{dove.enabled?'Mute spoken replies':'Turn on spoken replies'}</button>
      <button type="button" role="switch" aria-checked={dove.idleThoughts} className="dove-settings-row" onClick={()=>dove.setIdleThoughts(!dove.idleThoughts)}>Passing thoughts <span aria-hidden="true">{dove.idleThoughts?'On':'Off'}</span></button>
      <button type="button" className="dove-settings-row" onClick={()=>{c.switchText();setSettings(false);}}>Use text only</button>
      <button type="button" className="dove-settings-row" onClick={()=>{c.clear();setSettings(false);}}>Clear this conversation</button>
      <p className="dove-settings-note">You are in control. Closing Dove or switching to text stops the microphone. Your conversation stays here until you clear it or leave this session.</p>
    </section></div>}
  </section>;
}
