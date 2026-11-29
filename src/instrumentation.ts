export async function register() {
 if(process.env.NEXT_RUNTIME==='nodejs'&&process.env.OCR_URL){
  const {tickJobs}=await import('../local/jobs');
  setInterval(()=>{tickJobs().catch(()=>{});},3000).unref();
 }
}
