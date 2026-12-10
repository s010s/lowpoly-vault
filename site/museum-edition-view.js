const stage = document.querySelector('#stage');
const start = document.querySelector('#start');
const play = document.querySelector('#play');
const download = document.querySelector('#download');
const poster = document.querySelector('#poster');
const status = document.querySelector('#status');
const zh = document.documentElement.lang === 'zh-CN';
const text = zh
  ? { loading: '正在加载模型…', failed: '3D 加载失败。可以重试或下载 GLB。', play: '播放动作', pause: '暂停动作' }
  : { loading: 'Loading 3D model…', failed: 'The 3D model could not load. Retry or download the GLB.', play: 'Play animation', pause: 'Pause animation' };

start.hidden = false;
start.addEventListener('click', async () => {
  start.disabled = true;
  stage.dataset.state = 'loading';
  status.textContent = text.loading;
  try {
    const { mountMuseumEdition } = await import('./museum-edition-renderer.js');
    const controls = await mountMuseumEdition(stage, download.href, stage.dataset.sha256, Number(stage.dataset.bytes));
    poster.hidden = true;
    start.hidden = true;
    status.textContent = '';
    stage.dataset.state = 'ready';
    play.hidden = false;
    const updateLabel = () => { play.textContent = controls.playing ? text.pause : text.play; };
    play.onclick = () => { controls.playing = !controls.playing; updateLabel(); };
    updateLabel();
  } catch (error) {
    stage.dataset.state = 'failed';
    status.textContent = text.failed;
    console.error('Museum edition unavailable', error);
  } finally {
    start.disabled = false;
  }
});
