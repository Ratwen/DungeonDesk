using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Collections.Generic;

class Launcher {
    static readonly Dictionary<string,string> Mime = new Dictionary<string,string> {
        {".otf","font/otf"}, {".html","text/html; charset=utf-8"}, {".css","text/css"}, {".js","text/javascript"},
        {".webmanifest","application/manifest+json"}, {".svg","image/svg+xml"}, {".png","image/png"}
    };
    static int port = 4173;
    static readonly string Root = Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"dist");
    static void Serve(object state) {
        using (var client = (TcpClient)state) {
            client.ReceiveTimeout = 4000;
            client.SendTimeout = 6000;
            try {
                using (var io = client.GetStream()) {
                    var bytes = new byte[16384];
                    int n=0;
                    while (n < bytes.Length) {
                        int read=io.ReadByte();
                        if (read < 0) return;
                        bytes[n++]=(byte)read;
                        if(n>=4 && bytes[n-4]==13 && bytes[n-3]==10 && bytes[n-2]==13 && bytes[n-1]==10) break;
                    }
                    var lines=Encoding.ASCII.GetString(bytes,0,n).Split('\n');
                    var request=Regex.Match(lines[0],@"^(GET|HEAD) /((?:assets/)?[a-zA-Z0-9._-]*)(?:\?[^ ]*)? HTTP/1\.[01]\r$");
                    bool host=Array.Exists(lines, l=>l.Trim().Equals("Host: 127.0.0.1:"+port,StringComparison.OrdinalIgnoreCase));
                    var path=request.Groups[2].Value;
                    var file=Path.Combine(Root,path==""?"index.html":path);
                    string type="text/plain";
                    bool ok=host && request.Success && Mime.TryGetValue(Path.GetExtension(file), out type) && File.Exists(file);
                    var data=ok?File.ReadAllBytes(file):new byte[0];
                    var header=Encoding.ASCII.GetBytes("HTTP/1.1 "+(ok?"200 OK":"404 Not Found")+"\r\nConnection: close\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nContent-Type: "+type+"\r\nContent-Length: "+data.Length+"\r\n\r\n");
                    io.Write(header,0,header.Length);
                    if(request.Groups[1].Value=="GET")io.Write(data,0,data.Length);
                }
            } catch(IOException) {} catch(SocketException) {} catch(UnauthorizedAccessException) {}
        }
    }
    static int Main() {
        var setting=Environment.GetEnvironmentVariable("PORT");
        if(setting!=null && (!Int32.TryParse(setting,out port)||port<1||port>65535))return 2;
        var url="http://127.0.0.1:"+port+"/";
        var server=new TcpListener(IPAddress.Loopback,port);
        try {
            server.Start();
            Console.WriteLine("DungeonDesk  "+url+"   Ctrl+C to stop");
            if(Environment.GetEnvironmentVariable("DD_TEST")==null)try {Process.Start(url);} catch(Exception){Console.WriteLine("Open the address above in your browser.");}
            while(true)ThreadPool.QueueUserWorkItem(Serve,server.AcceptTcpClient());
        } catch(SocketException e) {Console.Error.WriteLine("Cannot listen on "+url+" Check whether DungeonDesk is already running. "+e.Message);return 1;}
        finally {server.Stop();}
    }
}
