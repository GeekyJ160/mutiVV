package com.multiverse.connect;

import java.io.*;
import java.security.GeneralSecurityException;
import java.util.*;
import java.util.concurrent.*;

public final class MeshProtocolTest {
    private static void check(boolean value,String label){if(!value)throw new AssertionError(label);}
    private static MeshProtocol.Session[] pair(byte[] a,byte[] b)throws Exception{
        // In-memory pipes keep this protocol test deterministic in sandboxes
        // where loopback TCP accept/connect is unavailable.
        PipedInputStream hostIn=new PipedInputStream(8192);
        PipedOutputStream clientOut=new PipedOutputStream(hostIn);
        PipedInputStream clientIn=new PipedInputStream(8192);
        PipedOutputStream hostOut=new PipedOutputStream(clientIn);
        ExecutorService pool=Executors.newSingleThreadExecutor();
        try{
            Future<MeshProtocol.Session> result=pool.submit(()->MeshProtocol.handshake(hostIn,hostOut,a,true));
            MeshProtocol.Session c=MeshProtocol.handshake(clientIn,clientOut,b,false);
            MeshProtocol.Session h=result.get(3,TimeUnit.SECONDS);
            UUID id=UUID.randomUUID();
            c.send(MeshProtocol.message(MeshProtocol.MESSAGE,id,"Offline check-in 👋"));
            byte[] msg=h.receive();check(msg[0]==MeshProtocol.MESSAGE,"message type");check(id.equals(MeshProtocol.id(msg)),"message id");
            check("Offline check-in 👋".equals(MeshProtocol.text(msg)),"message content");
            h.send(MeshProtocol.message(MeshProtocol.ACK,id,""));byte[] ack=c.receive();
            check(ack[0]==MeshProtocol.ACK&&id.equals(MeshProtocol.id(ack)),"authenticated receipt");
            UUID second=UUID.randomUUID();h.send(MeshProtocol.message(MeshProtocol.MESSAGE,second,"Return"));check(second.equals(MeshProtocol.id(c.receive())),"reverse message");
            return new MeshProtocol.Session[]{c,h};
        }finally{
            pool.shutdownNow();
            clientOut.close();hostOut.close();clientIn.close();hostIn.close();
        }
    }
    private static byte[] encryptedFrame(byte[] key)throws Exception{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        MeshProtocol.Session s=new MeshProtocol.Session(new DataInputStream(new ByteArrayInputStream(new byte[0])),new DataOutputStream(bytes),key,key);
        s.send(MeshProtocol.message(MeshProtocol.MESSAGE,UUID.randomUUID(),"private"));
        return bytes.toByteArray();
    }
    private static MeshProtocol.Session reader(byte[] key,byte[] raw){
        return new MeshProtocol.Session(new DataInputStream(new ByteArrayInputStream(raw)),new DataOutputStream(new ByteArrayOutputStream()),key,key);
    }
    public static void main(String[] args)throws Exception{
        String token=MeshProtocol.invite();check(token.matches("[a-f0-9]{32}"),"invite format");check(!token.equals(MeshProtocol.invite()),"fresh random invite");
        byte[] secret=MeshProtocol.decodeInvite(token);pair(secret,secret);
        try{pair(secret,MeshProtocol.decodeInvite(MeshProtocol.invite()));throw new AssertionError("wrong invite was accepted");}catch(GeneralSecurityException expected){}
        try{MeshProtocol.decodeInvite("123456");throw new AssertionError("short invite accepted");}catch(IllegalArgumentException expected){}
        byte[] key=new byte[32];Arrays.fill(key,(byte)5);byte[] frame=encryptedFrame(key);byte[] tampered=frame.clone();tampered[tampered.length-1]^=1;
        try{reader(key,tampered).receive();throw new AssertionError("tamper accepted");}catch(GeneralSecurityException expected){}
        ByteArrayOutputStream combined=new ByteArrayOutputStream();combined.write(frame);combined.write(frame);MeshProtocol.Session repeated=reader(key,combined.toByteArray());repeated.receive();
        try{repeated.receive();throw new AssertionError("replay accepted");}catch(GeneralSecurityException expected){}
        try{reader(key,new byte[]{0,0,127,127}).receive();throw new AssertionError("oversized frame accepted");}catch(IOException expected){}
        try{MeshProtocol.message(MeshProtocol.MESSAGE,UUID.randomUUID(),"é".repeat(1025));throw new AssertionError("oversized UTF-8 message accepted");}catch(IllegalArgumentException expected){}
        System.out.println("PASS: randomized invitations, mutual authentication, UTF-8 messages, bidirectional encryption, peer ACK, wrong invite rejection, tamper rejection, replay rejection, bounded frames and UTF-8 limits.");
    }
}
