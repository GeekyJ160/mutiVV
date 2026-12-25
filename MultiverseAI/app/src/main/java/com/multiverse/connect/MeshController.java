package com.multiverse.connect;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.*;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;

/** One consenting paired peer. No background scanning, routing, relay or autonomous alert delivery. */
final class MeshController {
    private static final UUID SERVICE=UUID.fromString("6341b052-2ae1-47c4-9573-7560eea43213");
    private final Activity activity;
    private final BluetoothAdapter adapter;
    private final ExecutorService workers=Executors.newCachedThreadPool();
    private final ScheduledExecutorService timers=Executors.newSingleThreadScheduledExecutor();
    private final ArrayList<JSONObject> messages=new ArrayList<>();
    private String status="Idle",invite="",peer="";
    private Link link;
    private boolean closed;
    private static final class Link {
        volatile BluetoothServerSocket server;
        volatile BluetoothSocket socket;
        volatile MeshProtocol.Session session;
        final LinkedHashMap<UUID,JSONObject> pending=new LinkedHashMap<>();
    }
    MeshController(Activity activity){
        this.activity=activity;
        BluetoothManager manager=(BluetoothManager)activity.getSystemService(Context.BLUETOOTH_SERVICE);
        adapter=manager==null?null:manager.getAdapter();
    }
    boolean permitted(){return Build.VERSION.SDK_INT<31||activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)==PackageManager.PERMISSION_GRANTED;}
    synchronized String snapshot(){
        JSONObject o=new JSONObject();JSONArray list=new JSONArray();
        try{
            o.put("supported",adapter!=null);o.put("permission",permitted());
            boolean enabled=adapter!=null&&permitted()&&adapter.isEnabled();
            o.put("enabled",enabled);o.put("status",status);o.put("invite",invite);o.put("peer",peer);o.put("busy",link!=null);o.put("connected",link!=null&&link.session!=null);
            if(enabled)for(BluetoothDevice d:adapter.getBondedDevices()){JSONObject item=new JSONObject();item.put("id",d.getAddress());item.put("name",d.getName()==null?"Paired device":d.getName());list.put(item);}
            o.put("devices",list);o.put("messages",new JSONArray(messages));
        }catch(Exception e){try{o.put("error","Bluetooth unavailable or permission changed.");}catch(Exception ignored){}}
        return o.toString();
    }
    private boolean available(){return !closed&&adapter!=null&&permitted()&&adapter.isEnabled();}
    private synchronized boolean live(Link x){return link==x&&!closed;}
    synchronized String host(){
        if(!available())return "Enable Bluetooth and grant Nearby devices permission.";
        if(link!=null)return "Disconnect the current session first.";
        Link x=new Link();link=x;invite=MeshProtocol.invite();peer="";status="Waiting for paired peer (60 seconds)";
        byte[] secret=MeshProtocol.decodeInvite(invite);
        workers.execute(()->run(x,null,secret,true));return "";
    }
    synchronized String connect(String address,String token){
        if(!available())return "Enable Bluetooth and grant Nearby devices permission.";
        if(link!=null)return "Disconnect the current session first.";
        byte[] secret;try{secret=MeshProtocol.decodeInvite(token);}catch(Exception e){return e.getMessage();}
        BluetoothDevice selected=null;
        for(BluetoothDevice d:adapter.getBondedDevices())if(d.getAddress().equals(address)){selected=d;break;}
        if(selected==null){Arrays.fill(secret,(byte)0);return "Select a currently paired phone.";}
        Link x=new Link();link=x;invite="";peer="";status="Connecting and authenticating";
        final BluetoothDevice device=selected;workers.execute(()->run(x,device,secret,false));return "";
    }
    private void run(Link x,BluetoothDevice device,byte[] secret,boolean host){
        ScheduledFuture<?> timeout=null;
        try{
            if(host){
                BluetoothServerSocket s=adapter.listenUsingRfcommWithServiceRecord("Multiverse AI Mesh",SERVICE);
                synchronized(this){if(!live(x)){s.close();return;}x.server=s;}
                BluetoothSocket accepted=s.accept(60000);s.close();
                synchronized(this){if(!live(x)){accepted.close();return;}x.socket=accepted;x.server=null;status="Authenticating peer";}
                if(accepted.getRemoteDevice().getBondState()!=BluetoothDevice.BOND_BONDED)throw new IOException("Unpaired peer");
            }else{
                BluetoothSocket socket=device.createRfcommSocketToServiceRecord(SERVICE);
                synchronized(this){if(!live(x)){socket.close();return;}x.socket=socket;}
            }
            timeout=timers.schedule(()->{synchronized(this){if(live(x)&&x.session==null)finish(x,"Connection or authentication timed out");}},20,TimeUnit.SECONDS);
            if(!host)x.socket.connect();
            MeshProtocol.Session session=MeshProtocol.handshake(x.socket.getInputStream(),x.socket.getOutputStream(),secret,host);
            synchronized(this){if(!live(x))return;x.session=session;invite="";String name=x.socket.getRemoteDevice().getName();peer=name==null?"Paired peer":name;status="Encrypted session connected";}
            timeout.cancel(false);
            while(live(x)){
                byte[] f=session.receive();
                if(f.length<17)throw new IOException("Invalid message");
                UUID id=MeshProtocol.id(f);
                if(f[0]==MeshProtocol.MESSAGE&&f.length>17){
                    synchronized(this){if(!live(x))return;add("Received",MeshProtocol.text(f),"Received by this app");}
                    session.send(MeshProtocol.message(MeshProtocol.ACK,id,""));
                }else if(f[0]==MeshProtocol.ACK&&f.length==17){
                    synchronized(this){if(!live(x))return;JSONObject item=x.pending.remove(id);if(item!=null)item.put("state","Acknowledged by peer app");}
                }else throw new IOException("Unknown frame");
            }
        }catch(Exception e){synchronized(this){if(live(x))finish(x,"Session ended — disconnected or authentication failed");}}
        finally{Arrays.fill(secret,(byte)0);if(timeout!=null)timeout.cancel(false);synchronized(this){if(live(x))finish(x,"Disconnected");}}
    }
    private JSONObject add(String direction,String text,String state){
        JSONObject j=new JSONObject();try{j.put("direction",direction);j.put("text",text);j.put("state",state);}catch(Exception ignored){}
        messages.add(j);while(messages.size()>100)messages.remove(0);return j;
    }
    synchronized String send(String text){
        Link x=link;if(x==null||x.session==null)return "Connect to an authenticated peer first.";
        if(text==null||text.trim().isEmpty())return "Enter a message.";
        if(x.pending.size()>=16)return "Too many messages awaiting acknowledgment.";
        UUID id=UUID.randomUUID();byte[] frame;
        try{frame=MeshProtocol.message(MeshProtocol.MESSAGE,id,text);}catch(Exception e){return "Message exceeds 2048 UTF-8 bytes.";}
        JSONObject item=add("Sent",text,"Awaiting peer acknowledgment");x.pending.put(id,item);
        workers.execute(()->{try{if(live(x))x.session.send(frame);}catch(Exception e){synchronized(this){if(live(x))finish(x,"Disconnected during send");}}});
        timers.schedule(()->{synchronized(this){if(live(x)){JSONObject pending=x.pending.remove(id);if(pending!=null)try{pending.put("state","No acknowledgment — delivery unconfirmed");}catch(Exception ignored){}}}},20,TimeUnit.SECONDS);
        return "";
    }
    private synchronized void finish(Link x,String reason){
        if(link!=x)return;
        link=null;invite="";peer="";status=reason;
        for(JSONObject j:x.pending.values())try{j.put("state","Disconnected — delivery unconfirmed");}catch(Exception ignored){}
        x.pending.clear();
        try{if(x.server!=null)x.server.close();}catch(Exception ignored){}
        try{if(x.socket!=null)x.socket.close();}catch(Exception ignored){}
    }
    synchronized void stop(){if(link!=null)finish(link,"Disconnected");}
    synchronized void clear(){messages.clear();}
    synchronized void close(){stop();closed=true;workers.shutdownNow();timers.shutdownNow();}
}
