"use client";
type User = { $id: string; name: string; email: string };
async function request(path:string,method='GET',body?:unknown) {
 const response=await fetch(path,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,cache:'no-store'});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed');return data;
}
export const account = {
 get:async():Promise<User>=>(await request('/api/auth/me')).user,
 createEmailPasswordSession:async(email:string,password:string)=>request('/api/auth/login','POST',{email,password}),
 deleteSession:async(id:string)=>request('/api/auth/logout','POST',{session:id}),
 deleteSessions:async()=>request('/api/auth/logout','POST',{all:true}),
};
export async function uploadReceipt(id:string,file:File) {
 const res=await fetch(`/api/receipts/${encodeURIComponent(id)}`,{method:'POST',headers:{'Content-Type':file.type,'X-File-Name':encodeURIComponent(file.name)},body:file});
 if(!res.ok){const data=await res.json();throw Error(data.error||'Upload failed');}
}
