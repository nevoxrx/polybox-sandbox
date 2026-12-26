# PolyBox Sandbox

A 3D physics sandbox that runs in the browser, on computers and phones. Build, drive, fly, ride the trains, or open a server and play with friends.

## Play

Open the website of this repository (Settings, Pages shows its address). Nothing has to be installed or built.

To run it on your own computer, serve this folder with any web server, for example:

    python3 -m http.server 8000

and open http://localhost:8000. Opening index.html as a file does not work, because browsers do not load modules that way.

## Playing together

Choose Multiplayer, then Create a server. Open servers show up in everybody's list. Players connect directly to each other (WebRTC, found through the public PeerJS service). Where a network does not allow that, the game goes through the relay in the folder `relay`, once its address is set.

## Made with

Three.js, Rapier and PeerJS. Sounds and other sources are listed under Credits in the main menu.
