package com.multiverse.connect;

import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.content.Context;
import android.net.*;
import android.provider.Settings;
import android.webkit.*;
import android.widget.*;
import android.view.View;
import android.view.ViewGroup;
import android.app.AlertDialog;
import java.io.*;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.*;
import java.net.*;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MainActivity extends Activity {
    private static final String HOME = "file:///android_asset/index.html";
    private static final String KEY = "multiverse_draft_aes";
    private ConnectivityManager cm;
    private WebView web, console;
    private LinearLayout container;
    private Button liveButton, labButton;
    private boolean showingLab=false;
    private static final String LAB="https://multiverse.local/console/index.html";
    private static final String LAB_ORIGIN="https://multiverse.local";
    private volatile boolean registered=false;
    private final Map<Network,Boolean> blocked = new ConcurrentHashMap<>();
    private final ConnectivityManager.NetworkCallback defaultCallback = new ConnectivityManager.NetworkCallback(){
        @Override public void onAvailable(Network n){refreshLive();}
        @Override public void onLost(Network n){blocked.remove(n);refreshLive();}
        @Override public void onCapabilitiesChanged(Network n, NetworkCapabilities c){refreshLive();}
        @Override public void onBlockedStatusChanged(Network n,boolean b){blocked.put(n,b);refreshLive();}
    };
    private String pendingExport=null;
    private void refreshLive(){runOnUiThread(()->{if(!destroyed&&web!=null&&!showingLab)web.evaluateJavascript("if(typeof refresh==='function') refresh()",null);});}
    private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private Button tab(String label){Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setTextSize(13);b.setTextColor(0xffe8edf5);return b;}
    private void showLab(boolean lab){
        showingLab=lab; if(lab)mesh.stop();
        web.setVisibility(lab?View.GONE:View.VISIBLE);
        console.setVisibility(lab?View.VISIBLE:View.GONE);
        liveButton.setBackgroundColor(lab?0xff172133:0xff116477);
        labButton.setBackgroundColor(lab?0xff9b5515:0xff172133);
        if(!lab)refreshLive();
    }
    private MeshController mesh;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean probing = new AtomicBoolean(false);
    private volatile boolean destroyed = false;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        cm = (ConnectivityManager)getSystemService(Context.CONNECTIVITY_SERVICE);
        mesh = new MeshController(this);
        web = new WebView(this);
        web.setBackgroundColor(0xff080e1c);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setBlockNetworkLoads(true);
        WebView.setWebContentsDebuggingEnabled(false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r){return !HOME.equals(r.getUrl().toString());}
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(),"MultiverseNative");
        console=new WebView(this);
        console.setBackgroundColor(0xff07090e);
        WebSettings cs=console.getSettings();
        cs.setJavaScriptEnabled(true);cs.setDomStorageEnabled(true);
        cs.setAllowFileAccess(false);cs.setAllowContentAccess(false);
        cs.setAllowFileAccessFromFileURLs(false);cs.setAllowUniversalAccessFromFileURLs(false);
        console.setWebChromeClient(new WebChromeClient());
        console.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){return !LAB.equals(req.getUrl().toString());}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
                Uri u=req.getUrl(); String path=u.getPath();
                if(!"https".equals(u.getScheme())||!"multiverse.local".equals(u.getHost())||u.getPort()!=-1||path==null||!path.startsWith("/console/")||path.contains("..")||!req.getMethod().equals("GET"))
                    return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
                try {
                    String mime=path.endsWith(".html")?"text/html":path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":path.endsWith(".svg")?"image/svg+xml":path.endsWith(".png")?"image/png":path.endsWith(".woff2")?"font/woff2":"application/octet-stream";
                    Map<String,String> headers=new java.util.HashMap<>();
                    headers.put("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'");
                    headers.put("X-Content-Type-Options","nosniff");
                    return new WebResourceResponse(mime,"UTF-8",200,"OK",headers,getAssets().open(path.substring(1)));
                }catch(Exception e){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
            }
        });
        console.addJavascriptInterface(new ConsoleBridge(),"MultiverseConsole");
        container=new LinearLayout(this);container.setOrientation(LinearLayout.VERTICAL);container.setBackgroundColor(0xff080e1c);
        container.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets.consumeSystemWindowInsets();});
        LinearLayout tabs=new LinearLayout(this);tabs.setOrientation(LinearLayout.HORIZONTAL);
        liveButton=tab("LIVE DEVICE");labButton=tab("SIMULATION LAB");
        tabs.addView(liveButton,new LinearLayout.LayoutParams(0,dp(48),1));tabs.addView(labButton,new LinearLayout.LayoutParams(0,dp(48),1));
        container.addView(tabs);container.addView(web,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1));container.addView(console,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1));
        liveButton.setOnClickListener(v->showLab(false));labButton.setOnClickListener(v->showLab(true));
        setContentView(container);
        showLab(false);
        web.loadUrl(HOME);console.loadUrl(LAB);
    }
    @Override protected void onStart(){super.onStart();try{cm.registerDefaultNetworkCallback(defaultCallback);registered=true;}catch(Exception ignored){}}
    @Override protected void onResume(){super.onResume();if(web!=null)web.onResume();if(console!=null)console.onResume();refreshLive();}
    @Override protected void onPause(){if(web!=null)web.onPause();if(console!=null)console.onPause();super.onPause();}
    @Override protected void onStop(){if(mesh!=null)mesh.stop();if(registered){try{cm.unregisterNetworkCallback(defaultCallback);}catch(Exception ignored){}registered=false;}blocked.clear();super.onStop();}
    @Override protected void onDestroy(){
        if(mesh!=null)mesh.close();
        destroyed=true; executor.shutdownNow(); web.removeJavascriptInterface("MultiverseNative"); web.destroy();console.removeJavascriptInterface("MultiverseConsole");console.destroy(); super.onDestroy();
    }
    @Override public void onBackPressed(){if(showingLab){showLab(false);return;}super.onBackPressed();}
    private final class ConsoleBridge {
        @JavascriptInterface public String deviceSummary(){
            JSONObject j=new JSONObject();
            try{Network n=cm.getActiveNetwork();NetworkCapabilities c=n==null?null:cm.getNetworkCapabilities(n);
                j.put("route",c==null?"No default connection observed":label(c));
                j.put("status",c==null?"Unavailable":Boolean.TRUE.equals(blocked.get(n))?"App access blocked":c.hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL)?"Sign-in required":c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)?"Android reports validated":"Not validated");
                android.os.BatteryManager bm=(android.os.BatteryManager)getSystemService(BATTERY_SERVICE);
                int pct=bm==null?-1:bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY);
                if(pct>=0&&pct<=100)j.put("battery",pct);
            }catch(Exception ex){try{j.put("route","Unavailable");j.put("status","Android status unavailable");}catch(Exception ignored){}}
            return j.toString();
        }
        @JavascriptInterface public void exportReport(String name,String content,String mime){
            if(name==null||!name.matches("SIMULATION-[a-zA-Z0-9.-]{1,100}")||content==null||content.length()>1000000)return;
            runOnUiThread(()->{
                if(pendingExport!=null)return;
                pendingExport=content;
                Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(name.endsWith(".csv")?"text/csv":"application/json");i.putExtra(Intent.EXTRA_TITLE,name);
                try{startActivityForResult(i,71);}catch(Exception e){pendingExport=null;Toast.makeText(MainActivity.this,"Export destination unavailable.",Toast.LENGTH_LONG).show();}
            });
        }
    }
    @Override protected void onActivityResult(int req,int result,Intent data){
        super.onActivityResult(req,result,data);
        if(req==71){String content=pendingExport;pendingExport=null;
            if(result!=RESULT_OK||data==null||data.getData()==null||content==null)return;
            try(OutputStream out=getContentResolver().openOutputStream(data.getData(),"w")){
                if(out==null)throw new IOException("No stream");out.write(content.getBytes(StandardCharsets.UTF_8));
                Toast.makeText(this,"Simulation report saved",Toast.LENGTH_SHORT).show();
            }catch(Exception ex){Toast.makeText(this,"Export failed",Toast.LENGTH_LONG).show();}
        }
    }
    private String label(NetworkCapabilities c){
        if(c.hasTransport(NetworkCapabilities.TRANSPORT_VPN))return "VPN";
        if(c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI))return "Wi-Fi";
        if(c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR))return "Cellular";
        if(c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))return "Ethernet";
        if(c.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH))return "Bluetooth";
        return "Other";
    }
    private void emit(JSONObject o){
        runOnUiThread(()->{if(!destroyed)web.evaluateJavascript("window.nativeProbeResult("+o.toString()+")",null);});
    }
    private SecretKey key() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(ks.containsAlias(KEY))return (SecretKey)ks.getKey(KEY,null);
        KeyGenerator kg=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return kg.generateKey();
    }
    private final class Bridge {
        @JavascriptInterface public String meshSnapshot(){return mesh.snapshot();}
        @JavascriptInterface public void meshPermission(){runOnUiThread(()->{if(android.os.Build.VERSION.SDK_INT>=31&&!mesh.permitted())requestPermissions(new String[]{android.Manifest.permission.BLUETOOTH_CONNECT},41);});}
        @JavascriptInterface public void meshSettings(){runOnUiThread(()->startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS)));}
        @JavascriptInterface public String meshHost(){try{return mesh.host();}catch(Exception e){return "Bluetooth unavailable.";}}
        @JavascriptInterface public String meshConnect(String id,String token){try{return mesh.connect(id,token);}catch(Exception e){return "Bluetooth unavailable.";}}
        @JavascriptInterface public String meshSend(String text){return mesh.send(text);}
        @JavascriptInterface public void meshStop(){mesh.stop();}
        @JavascriptInterface public void meshClear(){mesh.clear();}
        @JavascriptInterface public String snapshot(){
            JSONObject result=new JSONObject(); JSONArray networks=new JSONArray();
            try {
                Network active=cm.getActiveNetwork();
                java.util.LinkedHashSet<Network> paths=new java.util.LinkedHashSet<>(java.util.Arrays.asList(cm.getAllNetworks()));if(active!=null)paths.add(active);
                for(Network n:paths){
                    NetworkCapabilities c=cm.getNetworkCapabilities(n);
                    if(c==null || (!n.equals(active)&&!c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)))continue;
                    JSONObject j=new JSONObject();
                    j.put("id",Long.toString(n.getNetworkHandle()));
                    j.put("name",label(c));j.put("active",n.equals(active));
                    j.put("blocked",Boolean.TRUE.equals(blocked.get(n)));
                    j.put("validated",c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED));
                    j.put("captive",c.hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL));
                    j.put("metered",!c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED));
                    j.put("down",c.getLinkDownstreamBandwidthKbps());j.put("up",c.getLinkUpstreamBandwidthKbps());
                    networks.put(j);
                }
                result.put("networks",networks);result.put("native",true);
            } catch(Exception e){try{result.put("error","Network status unavailable.");}catch(Exception ignored){}}
            return result.toString();
        }
        @JavascriptInterface public void settings(){runOnUiThread(()->{try{startActivity(new Intent(Settings.ACTION_WIRELESS_SETTINGS));}catch(Exception ignored){startActivity(new Intent(Settings.ACTION_SETTINGS));}});}
        @JavascriptInterface public void probe(String id){
            if(!probing.compareAndSet(false,true))return;
            executor.execute(()->{
                JSONObject result=new JSONObject();HttpURLConnection conn=null;
                try{
                    Network selected=null;
                    for(Network n:cm.getAllNetworks())if(Long.toString(n.getNetworkHandle()).equals(id)){selected=n;break;}
                    Network current=cm.getActiveNetwork();
                    NetworkCapabilities currentCaps=current==null?null:cm.getNetworkCapabilities(current);
                    if(currentCaps!=null&&currentCaps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)&&!current.equals(selected))throw new IllegalStateException("VPN is active.");
                    if(selected==null||!selected.equals(current)||Boolean.TRUE.equals(blocked.get(selected)))throw new IllegalStateException("Default connection unavailable or blocked.");
                    NetworkCapabilities c=cm.getNetworkCapabilities(selected);
                    if(c==null||!c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))throw new IllegalStateException("Connection is not validated.");
                    long start=android.os.SystemClock.elapsedRealtime();
                    conn=(HttpURLConnection)selected.openConnection(new URL("https://example.com/"));
                    conn.setConnectTimeout(6000);conn.setReadTimeout(6000);conn.setInstanceFollowRedirects(false);
                    conn.setUseCaches(false);conn.setRequestMethod("HEAD");
                    int code=conn.getResponseCode();result.put("ms",android.os.SystemClock.elapsedRealtime()-start);
                    result.put("status",code);result.put("ok",code>=200&&code<300);
                    result.put("id",id);
                }catch(Exception e){try{result.put("ok",false);result.put("error","Probe could not complete on this connection.");}catch(Exception ignored){}}
                finally{if(conn!=null)conn.disconnect();probing.set(false);emit(result);}
            });
        }
        @JavascriptInterface public synchronized String loadDraft(){
            try{
                String stored=getPreferences(MODE_PRIVATE).getString("draft",null);
                if(stored==null)return "";
                String[] parts=stored.split(":",2);
                Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
                return new String(c.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
            }catch(Exception e){return null;}
        }
        @JavascriptInterface public synchronized boolean saveDraft(String value){
            if(value==null||value.length()>4000)return false;
            try{
                if(value.isEmpty())return getPreferences(MODE_PRIVATE).edit().remove("draft").commit();
                Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
                String enc=Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
                return getPreferences(MODE_PRIVATE).edit().putString("draft",enc).commit();
            }catch(Exception e){return false;}
        }
        @JavascriptInterface public void shareDraft(String value){
            if(value==null||value.isEmpty()||value.length()>4000)return;
            runOnUiThread(()->{Intent i=new Intent(Intent.ACTION_SEND);i.setType("text/plain");i.putExtra(Intent.EXTRA_TEXT,value);startActivity(Intent.createChooser(i,"Share pending message"));});
        }
    }
}
