package com.multiverse.connect;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.crypto.*;
import javax.crypto.spec.*;

/** Versioned, bounded, authenticated one-hop session. Invite secret must be exchanged privately. */
final class MeshProtocol {
    static final int MAX_MESSAGE_BYTES=2048;
    static final int MAX_FRAME=1+16+MAX_MESSAGE_BYTES;
    static final byte MESSAGE=1, ACK=2;
    private static final SecureRandom RANDOM=new SecureRandom();
    private static final byte[] DOMAIN="MULTIVERSE-MESH-1".getBytes(StandardCharsets.US_ASCII);
    static String invite(){
        byte[] b=new byte[16];RANDOM.nextBytes(b);
        StringBuilder s=new StringBuilder(32);for(byte x:b)s.append(String.format(java.util.Locale.ROOT,"%02x",x&255));
        return s.toString();
    }
    static byte[] decodeInvite(String s){
        if(s==null||!s.matches("[0-9a-fA-F]{32}"))throw new IllegalArgumentException("Enter the 32-character invite code.");
        byte[] b=new byte[16];for(int i=0;i<16;i++)b[i]=(byte)Integer.parseInt(s.substring(i*2,i*2+2),16);return b;
    }
    private static byte[] hmac(byte[] key,String purpose,byte[] client,byte[] server)throws GeneralSecurityException{
        Mac m=Mac.getInstance("HmacSHA256");m.init(new SecretKeySpec(key,"HmacSHA256"));m.update(DOMAIN);m.update(purpose.getBytes(StandardCharsets.US_ASCII));m.update(client);return m.doFinal(server);
    }
    private static byte[] read(DataInputStream in,int n)throws IOException{byte[] b=new byte[n];in.readFully(b);return b;}
    static Session handshake(InputStream input,OutputStream output,byte[] secret,boolean host)throws Exception{
        DataInputStream in=new DataInputStream(input);DataOutputStream out=new DataOutputStream(output);
        byte[] client=new byte[32],server=new byte[32];
        if(host){
            client=read(in,32);RANDOM.nextBytes(server);out.write(server);out.write(hmac(secret,"server-proof",client,server));out.flush();
            if(!MessageDigest.isEqual(read(in,32),hmac(secret,"client-proof",client,server)))throw new GeneralSecurityException("Invite mismatch");
            out.write(hmac(secret,"server-confirm",client,server));out.flush();
        }else{
            RANDOM.nextBytes(client);out.write(client);out.flush();server=read(in,32);
            if(!MessageDigest.isEqual(read(in,32),hmac(secret,"server-proof",client,server)))throw new GeneralSecurityException("Invite mismatch");
            out.write(hmac(secret,"client-proof",client,server));out.flush();
            if(!MessageDigest.isEqual(read(in,32),hmac(secret,"server-confirm",client,server)))throw new GeneralSecurityException("Handshake not confirmed");
        }
        byte[] c2s=hmac(secret,"client-to-server-key",client,server),s2c=hmac(secret,"server-to-client-key",client,server);
        return new Session(in,out,host?s2c:c2s,host?c2s:s2c);
    }
    static final class Session{
        private final DataInputStream in;private final DataOutputStream out;
        private final byte[] sendKey,recvKey;private long sendSeq,recvSeq;
        Session(DataInputStream in,DataOutputStream out,byte[] sendKey,byte[] recvKey){this.in=in;this.out=out;this.sendKey=sendKey;this.recvKey=recvKey;}
        private byte[] crypt(int mode,byte[] key,long seq,byte[] bytes)throws GeneralSecurityException{
            if(seq<0||seq==Long.MAX_VALUE)throw new GeneralSecurityException("Sequence exhausted");
            byte[] nonce=ByteBuffer.allocate(12).putInt(0).putLong(seq).array();
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(mode,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,nonce));c.updateAAD(DOMAIN);return c.doFinal(bytes);
        }
        synchronized void send(byte[] plain)throws Exception{
            if(plain.length<17||plain.length>MAX_FRAME)throw new IOException("Invalid message size");
            byte[] cipher=crypt(Cipher.ENCRYPT_MODE,sendKey,sendSeq++,plain);out.writeInt(cipher.length);out.write(cipher);out.flush();
        }
        byte[] receive()throws Exception{
            int n=in.readInt();if(n<33||n>MAX_FRAME+16)throw new IOException("Invalid frame size");
            return crypt(Cipher.DECRYPT_MODE,recvKey,recvSeq++,read(in,n));
        }
    }
    static byte[] message(byte type,java.util.UUID id,String text){
        byte[] b=text.getBytes(StandardCharsets.UTF_8);if(b.length>MAX_MESSAGE_BYTES||(type==ACK&&b.length!=0)||(type==MESSAGE&&b.length==0))throw new IllegalArgumentException("Invalid message length");
        return ByteBuffer.allocate(17+b.length).put(type).putLong(id.getMostSignificantBits()).putLong(id.getLeastSignificantBits()).put(b).array();
    }
    static java.util.UUID id(byte[] frame){ByteBuffer b=ByteBuffer.wrap(frame);b.get();return new java.util.UUID(b.getLong(),b.getLong());}
    static String text(byte[] frame){return new String(frame,17,frame.length-17,StandardCharsets.UTF_8);}
}
