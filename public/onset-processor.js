class DrumOnsetProcessor extends AudioWorkletProcessor {
 constructor(){super();this.fast=0;this.slow=0;this.last=-Infinity;this.threshold=0.025;this.port.onmessage=e=>{if(e.data.type==='threshold')this.threshold=Math.max(0.001,Number(e.data.value)||0.025);};}
 process(inputs){const channels=inputs[0];if(!channels||!channels.length)return true;for(let i=0;i<channels[0].length;i++){let v=0;for(const c of channels)v=Math.max(v,Math.abs(c[i]||0));this.fast+=(v-this.fast)*0.12;this.slow+=(v-this.slow)*0.001;const t=(currentFrame+i)/sampleRate;if(this.fast>this.threshold&&this.fast>this.slow*3&&t-this.last>0.035){this.last=t;this.port.postMessage({type:'hit',time:t,level:this.fast});}}return true;}
}
registerProcessor('drum-onset',DrumOnsetProcessor);
