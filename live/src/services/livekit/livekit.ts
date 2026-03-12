import { AccessToken } from "livekit-server-sdk";
import { Config } from "../../config/config";
import { DiarizationService } from "../stt/dialization";
import { AudioStream, RemoteParticipant, RemoteTrack, RemoteTrackPublication, Room, RoomEvent, TrackKind } from "@livekit/rtc-node";
import { logger } from "../../utils/logger";

export class LivekitService {
    private diarizationService: DiarizationService;
    // private backendRoomName: string;
    // private room: Room;
    private livekitAPIKey: string;
    private livekitSecret: string;
    private livekitUrl: string;

    constructor(diarizationService: DiarizationService) {
        this.diarizationService = diarizationService;
        // this.backendRoomName = "backend-listener";
        this.livekitAPIKey = Config.livekitApiKey;
        this.livekitSecret = Config.livekitSecret;
        this.livekitUrl = Config.livekitUrl;
        // this.room = new ();
    }

    createRoom(roomName: string) {
        const room = new Room();
        this.addBackendRoomListeners(room, roomName);
        return room;
    }

    async connectToRoom(room: Room, roomName: string, token: string) {
        try {
            await room.connect(this.livekitUrl, token);
            console.log(`Backend connected to room: ${roomName}`);
        } catch (error: any) {
            logger.error(`Failed to connect backend to room ${roomName}:`);
            if (error instanceof Error) {
                logger.error(`Error details: ${error.message}`);
                logger.error(error.stack);
            } else {
                logger.error(`Unknown error: ${JSON.stringify(error, null, 2)}`);
            }
            throw error;
        }
    }

    private addBackendRoomListeners(room: Room, roomName: string) {
        room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, publication: RemoteTrackPublication, participant: RemoteParticipant) => {
            if (track.kind === TrackKind.KIND_AUDIO) {
                console.log("Processing room audio from:", participant.identity);

                // Initialize AudioStream with explicit sample rate to match Speechmatics config
                const audioStream = new AudioStream(track, 48000, 1);
                console.log("Audio Stream created with 48000Hz, 1 channel");

                // Process audio frames asynchronously
                (async () => {
                    for await (const frame of audioStream) {
                        await this.diarizationService.processAudioFrame(frame, roomName);
                    }
                })();
            }
        });

        room.on(RoomEvent.Disconnected, () => {
            console.log(`Backend disconnected from room ${roomName}`);
            this.diarizationService.closeClient(roomName);
        });

    }

    async createLawyerToken(roomName: string, identity: string, ttl: number) {
        try {
            const at = new AccessToken(this.livekitAPIKey, this.livekitSecret, {
                identity,
                ttl,
            });
            at.addGrant({
                room: roomName,
                roomJoin: true,
                canPublish: true,
                canSubscribe: false,
            });
            logger.info(`Lawyer token created for room ${roomName}`);
            return await at.toJwt();
        } catch (error: any) {
            logger.error({ error }, `Failed to create lawyer token for room ${roomName}:`);
            throw error;
        }
    }

    async createBackendToken(roomName: string, identity: string, ttl: number) {
        try {
            const at = new AccessToken(this.livekitAPIKey, this.livekitSecret, {
                identity,
                ttl,
            });
            at.addGrant({
                room: roomName,
                roomJoin: true,
                canPublish: false,
                canSubscribe: true,
            });
            return await at.toJwt();
        } catch (error: any) {
            console.error({ error }, `Failed to create backend token for room ${roomName}:`);
            throw error;
        }
    }
}