# PolyBox Sandbox

A 3D physics sandbox that runs in the browser, on computers and phones. Build, drive, fly, ride the trains, or open a server and play with friends.

## Play

Open the website of this repository (Settings, Pages shows its address). Nothing has to be installed or built.

To run it on your own computer, serve this folder with any web server, for example:

    python3 -m http.server 8000

and open http://localhost:8000. Opening index.html as a file does not work, because browsers do not load modules that way.

## Playing together

Choose Multiplayer, then Create a server. Open servers show up in everybody's list. Players connect directly to each other (WebRTC, found through the public PeerJS service). Where a network does not allow that, the game goes through the relay in the folder `relay`, once its address is set.

Voice chat: press O (hold to talk, tap to switch) or the microphone button on a phone. The browser asks for the microphone the first time; it is only open while the button is orange. Voice goes to the players on the same server and is not stored.

IP cameras, `cam_scan.py` and Windows 12 on the gaming PC are make-believe: the scanner only knows camera props that players put down on the same server.

## VR, controllers and hands

Main menu, "VR and controllers". Every button and every gesture can be given another job there.

- VR headsets such as Meta Quest: open the website in the browser of the headset and press Enter VR. Hands and controllers pick up things and people, a menu board spawns everything.
- Phones: "Phone in a viewer" splits the picture for a simple phone viewer.
- Gamepads and Joy-Cons work through the browser. The motion sensors of Joy-Cons need Chrome or Edge on a computer. They measure turning and swinging, not where the hand is in the room.
- Camera: play with bare hands and gestures. The pictures are looked at on the device, in `handworker.js`, which blocks every request to other servers, usage statistics of the library included.

## Photo studio

Choose the map Photo Studio (a black room without any light), or press Shift K, or "Photo studio" in the pause menu, to build on the map you are on.

- Add (Q): shapes, blocks, lights, people, weapons, vehicles, props, your own pictures. Move, Rotate and Scale show arrows to pull.
- Union and Negate join shapes or cut one out of another. Group keeps things together.
- Parallax takes parts out of a finished prop, a vehicle, a person or the scenery itself.
- People can be posed joint by joint and given other clothes, faces, colours and weapons. Hit damages props and vehicles.
- Photo opens the camera. Scenes saves sets in this browser. Sets and your own pictures stay on your device; other players on a server do not see them.

The gore effects live in `wrathbloodEngine.js` (the wrathblood engine); all its numbers are in `WrathbloodConfig`.

## Made with

Three.js (MIT licence), Rapier (Apache License 2.0), both in the folder `vendor`, PeerJS, three-bvh-csg and three-mesh-bvh (MIT licence, (c) Garrett Johnson) and MediaPipe Tasks (Apache License 2.0, see the folder `mediapipe`). Sounds and other sources are listed under Credits in the main menu.
