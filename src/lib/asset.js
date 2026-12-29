// The standalone edition embeds both public assets in the HTML itself.
export async function asset(name,signal){
 const payload=document.getElementById('payload-'+name)
 if(payload)return Uint8Array.from(atob(payload.textContent),c=>c.charCodeAt(0)).buffer
 const r=await fetch('./'+name,{credentials:'omit',signal})
 if(!r.ok)throw Error('Missing viewer asset')
 return r.arrayBuffer()
}
