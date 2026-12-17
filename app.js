/* My POS starter. Supabase anon key only; never use a service_role key in the browser. */
const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat("en-PH",{style:"currency",currency:settings.currency||"PHP"}).format(Number(n||0));
let sb=null, user=null, profile=null, products=[], sales=[], cart=[], settings={currency:"PHP",storeName:"My POS"};
const DB_NAME="my-pos-local", DB_VERSION=1;
let localDB;

function toast(msg){$("toast").textContent=msg;$("toast").style.display="block";setTimeout(()=>$("toast").style.display="none",3000)}
function show(id){["setup-screen","login-screen","app-screen"].forEach(x=>$(x).classList.toggle("hidden",x!==id))}
function openLocalDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains("pendingSales"))d.createObjectStore("pendingSales",{keyPath:"local_id"});if(!d.objectStoreNames.contains("cache"))d.createObjectStore("cache",{keyPath:"key"});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function store(name,mode="readonly"){return localDB.transaction(name,mode).objectStore(name)}
function reqPromise(req){return new Promise((res,rej)=>{req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error)})}
async function localPut(name,value){return reqPromise(store(name,"readwrite").put(value))}
async function localAll(name){return reqPromise(store(name).getAll())}
function setOnline(){const online=navigator.onLine;$("connection").textContent=online?"Online":"Offline – local mode";$("connection").style.color=online?"#bcebd0":"#ffd28b";$("sync-now").disabled=!online}
async function init(){
  localDB=await openLocalDB();setOnline();addEventListener("online",()=>{setOnline();syncPending()});addEventListener("offline",setOnline);
  if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});
  const cfg=JSON.parse(localStorage.getItem("pos-config")||"null");
  if(!cfg){show("setup-screen");return}
  connect(cfg.url,cfg.key);
}
function connect(url,key){
  if(!window.supabase){toast("Supabase library did not load. Connect to the internet and refresh.");return}
  sb=window.supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true}});
  sb.auth.getSession().then(async({data})=>{if(data.session){user=data.session.user;await afterLogin()}else show("login-screen")});
}
$("save-config").onclick=()=>{const url=$("sb-url").value.trim(),key=$("sb-key").value.trim();if(!url.startsWith("https://")||!key){toast("Enter a valid project URL and public anon key.");return}localStorage.setItem("pos-config",JSON.stringify({url,key}));connect(url,key)};
$("login").onclick=async()=>{const {data,error}=await sb.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(error){$("login-message").textContent=error.message;return}user=data.user;await afterLogin()};
$("logout").onclick=async()=>{await sb.auth.signOut();user=null;show("login-screen");$("logout").classList.add("hidden")};
async function afterLogin(){
  const {data,error}=await sb.from("profiles").select("role,full_name").eq("id",user.id).single();
  if(error){toast("Profile not found. Run the SQL setup and assign a role.");show("login-screen");return}
  profile=data;$("user-label").textContent=data.full_name||user.email;$("logout").classList.remove("hidden");
  show("app-screen");await loadAll();renderAll();if(navigator.onLine)syncPending();
}
async function loadAll(){
  const p=await sb.from("products").select("*").eq("is_active",true).order("name");
  if(!p.error){products=p.data;await localPut("cache",{key:"products",value:products})}
  else {const c=await reqPromise(store("cache").get("products"));products=c?.value||[]}
  const s=await sb.from("sales").select("id,receipt_no,total,payment_method,status,created_at").order("created_at",{ascending:false}).limit(200);
  if(!s.error)sales=s.data;
  const pending=await localAll("pendingSales");
  pending.forEach(x=>sales.unshift({id:x.local_id,receipt_no:x.receipt_no,total:x.total,payment_method:x.payment_method,status:"pending_sync",created_at:x.created_at}));
}
function renderAll(){renderProducts();renderProductTable();renderCart();renderSales();renderReports()}
function renderProducts(){
  const q=$("product-search").value.toLowerCase();
  $("product-grid").innerHTML="";
  products.filter(p=>p.name.toLowerCase().includes(q)||(p.sku||"").toLowerCase().includes(q)).forEach(p=>{
    const b=document.createElement("button");b.className="product-card";b.innerHTML=`<strong>${esc(p.name)}</strong><span>${money(p.price)}</span><small>Stock: ${p.stock_qty}</small>`;
    b.disabled=Number(p.stock_qty)<=0;b.onclick=()=>addToCart(p);$("product-grid").append(b);
  });
}
function addToCart(p){const line=cart.find(x=>x.product_id===p.id);if((line?.qty||0)>=Number(p.stock_qty)){toast("Not enough available stock.");return}if(line)line.qty++;else cart.push({product_id:p.id,name:p.name,sku:p.sku,price:Number(p.price),qty:1,stock_qty:Number(p.stock_qty)});renderCart()}
function renderCart(){
  $("cart-items").innerHTML=cart.length?"":"<p class='hint'>Add products to begin.</p>";
  cart.forEach(x=>{const d=document.createElement("div");d.className="cart-row";d.innerHTML=`<div><strong>${esc(x.name)}</strong><small>${money(x.price)} each</small></div><div class="qty"><button data-dec>-</button><b>${x.qty}</b><button data-inc>+</button></div>`;d.querySelector("[data-dec]").onclick=()=>{x.qty--;if(!x.qty)cart=cart.filter(y=>y!==x);renderCart()};d.querySelector("[data-inc]").onclick=()=>{if(x.qty>=x.stock_qty){toast("Not enough stock.");return}x.qty++;renderCart()};$("cart-items").append(d)});
  const total=cart.reduce((a,x)=>a+x.price*x.qty,0);$("subtotal").textContent=money(total);$("total").textContent=money(total);updateChange();
}
function updateChange(){const total=cart.reduce((a,x)=>a+x.price*x.qty,0),received=Number($("amount-received").value||0);$("change").textContent=money(Math.max(0,received-total))}
$("amount-received").oninput=updateChange;
$("clear-cart").onclick=()=>{cart=[];renderCart()};
$("complete-sale").onclick=async()=>{
  if(!cart.length){toast("Add at least one product.");return}
  const total=cart.reduce((a,x)=>a+x.price*x.qty,0),method=$("payment-method").value,received=Number($("amount-received").value||0);
  if(method==="cash"&&received<total){toast("Amount received is less than the total.");return}
  const sale={local_id:crypto.randomUUID(),receipt_no:"POS-"+Date.now(),created_at:new Date().toISOString(),payment_method:method,total,amount_received:received,change_amount:Math.max(0,received-total),items:cart.map(x=>({product_id:x.product_id,name:x.name,sku:x.sku,unit_price:x.price,quantity:x.qty,line_total:x.price*x.qty}))};
  if(navigator.onLine){try{await submitSale(sale);toast("Sale completed and saved.");}catch(e){await queueSale(sale);toast("Could not reach server. Sale queued on this device.");}}
  else {await queueSale(sale);toast("Offline sale saved on this device; sync pending.");}
  cart=[];$("amount-received").value="";await loadAll();renderAll();
};
async function queueSale(sale){await localPut("pendingSales",sale)}
async function submitSale(sale){
  const {data,error}=await sb.rpc("pos_checkout",{p_receipt_no:sale.receipt_no,p_payment_method:sale.payment_method,p_total:sale.total,p_amount_received:sale.amount_received,p_change_amount:sale.change_amount,p_items:sale.items});
  if(error)throw error;return data;
}
async function syncPending(){
  if(!sb||!user||!navigator.onLine)return;
  const pending=await localAll("pendingSales");let done=0;
  for(const sale of pending){try{await submitSale(sale);await reqPromise(store("pendingSales","readwrite").delete(sale.local_id));done++}catch(e){$("sync-status").textContent=`${done} synced; ${pending.length-done} still pending. Check stock and connection.`;break}}
  $("sync-status").textContent=done?`${done} offline sale(s) synchronized.`:"No pending sales to synchronize.";
  await loadAll();renderAll();
}
$("sync-now").onclick=syncPending;
function renderProductTable(){
  $("products-table").innerHTML="";
  products.forEach(p=>{const tr=document.createElement("tr");tr.innerHTML=`<td>${esc(p.name)}</td><td>${esc(p.sku||"")}</td><td>${money(p.price)}</td><td>${p.stock_qty}</td><td><button class="secondary" data-edit>Edit</button></td>`;tr.querySelector("button").onclick=()=>openProduct(p);$("products-table").append(tr)});
}
function openProduct(p=null){$("product-dialog-title").textContent=p?"Edit product":"Add product";$("edit-id").value=p?.id||"";$("edit-name").value=p?.name||"";$("edit-sku").value=p?.sku||"";$("edit-price").value=p?.price??"";$("edit-stock").value=p?.stock_qty??0;$("product-error").textContent="";$("product-dialog").showModal()}
$("add-product").onclick=()=>openProduct();$("cancel-product").onclick=()=>$("product-dialog").close();
$("product-form").onsubmit=async e=>{e.preventDefault();const payload={name:$("edit-name").value.trim(),sku:$("edit-sku").value.trim()||null,price:Number($("edit-price").value),stock_qty:Number($("edit-stock").value),is_active:true};if(payload.price<0||payload.stock_qty<0){$("product-error").textContent="Price and stock cannot be negative.";return}
 let result=$("edit-id").value?await sb.from("products").update(payload).eq("id",$("edit-id").value):await sb.from("products").insert(payload);
 if(result.error){$("product-error").textContent=result.error.message;return}$("product-dialog").close();await loadAll();renderAll();toast("Product saved.")};
function renderSales(){$("sales-table").innerHTML="";sales.slice(0,200).forEach(s=>{const tr=document.createElement("tr");tr.innerHTML=`<td>${new Date(s.created_at).toLocaleString()}</td><td>${esc(s.receipt_no)}</td><td>${esc(s.payment_method)}</td><td>${money(s.total)}</td><td>${esc(s.status||"completed")}</td>`;$("sales-table").append(tr)})}
function renderReports(){const today=new Date().toDateString(),todays=sales.filter(s=>new Date(s.created_at).toDateString()===today);$("today-total").textContent=money(todays.reduce((a,s)=>a+Number(s.total),0));$("today-count").textContent=todays.length;$("product-count").textContent=products.length;$("low-stock").textContent=products.filter(p=>Number(p.stock_qty)<=5).length}
$("export-sales").onclick=()=>{const rows=[["Date","Receipt","Payment","Total","Status"],...sales.map(s=>[s.created_at,s.receipt_no,s.payment_method,s.total,s.status||"completed"])];const csv=rows.map(r=>r.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="pos-sales.csv";a.click();URL.revokeObjectURL(a.href)};
document.querySelectorAll(".tabs button").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tabs button").forEach(x=>x.classList.toggle("active",x===b));document.querySelectorAll(".tab-content").forEach(x=>x.classList.add("hidden"));$("tab-"+b.dataset.tab).classList.remove("hidden")});
$("product-search").oninput=renderProducts;
$("save-settings").onclick=()=>{settings={currency:$("currency").value,storeName:$("store-name").value.trim()||"My POS"};localStorage.setItem("pos-settings",JSON.stringify(settings));$("brand").textContent=settings.storeName;toast("Settings saved.")};
$("edit-connection").onclick=()=>{localStorage.removeItem("pos-config");location.reload()};
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
try{settings={...settings,...JSON.parse(localStorage.getItem("pos-settings")||"{}")};$("brand").textContent=settings.storeName;$("currency").value=settings.currency}catch{}
init().catch(e=>{console.error(e);toast("Unable to initialize local storage.")});
