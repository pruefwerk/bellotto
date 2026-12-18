<script lang="ts">
 import {onMount} from 'svelte'
 import {site,block,createScene} from '@pruefwerk/bellotto'
 import {createViewer,type Viewer} from '@pruefwerk/bellotto/viewer'
 let host:HTMLDivElement
 let viewer:Viewer|undefined
 let floor=$state('f0')
 const doc=site([block('oak','rectangle',{floors:3,roof:'gabled'})],'Oak House')
 const scene=createScene(doc)
 onMount(()=>{
   viewer=createViewer(host,scene,{view:'floor',physical:true,floor})
   return ()=>viewer?.destroy()
 })
 function change(event:Event){
   floor=(event.currentTarget as HTMLSelectElement).value
   viewer?.update({floor})
 }
</script>
<svelte:head><title>Bellotto · Oak House</title></svelte:head>
<main>
 <h1>{doc.name}</h1>
 <label>Storey
  <select value={floor} onchange={change}>
   {#each doc.buildings[0].wings[0].model.floors as f}
    <option value={f.id}>{f.name}</option>
   {/each}
  </select>
 </label>
 <div bind:this={host}></div>
</main>
<style>
 main{font:16px system-ui;max-width:70rem;margin:2rem auto;color:#183346}
 select{font:inherit;padding:.45rem}
 div{height:65vh;margin-top:1rem}
</style>
