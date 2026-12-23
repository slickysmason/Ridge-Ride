'use strict';

// Music: open Spotify or YouTube Music, start your playlist, come back. The coach talks over it.
// (A web app can't play your Spotify or YouTube Music library itself, so this launches the app: on
// Android the installed app, on a computer the web player in a new tab.)
const ridgeMusic=(()=>{
  const key='ridge-ride-music-v1';
  const android=/Android/i.test(navigator.userAgent);
  const services={
    spotify:{name:'Spotify',web:'https://open.spotify.com/',
      app:'intent://open#Intent;scheme=spotify;package=com.spotify.music;S.browser_fallback_url='+encodeURIComponent('https://open.spotify.com/')+';end'},
    ytmusic:{name:'YouTube Music',web:'https://music.youtube.com/',
      app:'intent://music.youtube.com/#Intent;scheme=https;package=com.google.android.apps.youtube.music;S.browser_fallback_url='+encodeURIComponent('https://music.youtube.com/')+';end'}
  };
  let last=null;
  try{last=localStorage.getItem(key);}catch{}
  function launch(id){
    const service=services[id];
    if(!service)return;
    last=id;
    try{localStorage.setItem(key,id);}catch{}
    if(android)location.href=service.app;
    else window.open(service.web,'ridge-music','noopener');
    dialog()?.close();
  }
  const dialog=()=>document.getElementById('music-dialog');
  function open(){
    const d=dialog();
    if(!d)return;
    for(const button of d.querySelectorAll('[data-music]'))button.classList.toggle('last',button.dataset.music===last);
    d.querySelector('.music-tip').textContent=android ?
      'The app opens: start a playlist, then switch back to Ridge Ride. Best before you start riding: while you’re in the music app, the ride pauses its drawing.' :
      'The web player opens in a new tab: start a playlist there and come back to this tab.';
    if(!d.open)d.showModal();
  }
  function bind(){
    for(const button of document.querySelectorAll('[data-music]'))button.addEventListener('click',()=>launch(button.dataset.music));
    for(const button of document.querySelectorAll('[data-open-music]'))button.addEventListener('click',open);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else bind();
  return {open,launch,services};
})();
window.ridgeMusic=ridgeMusic;
