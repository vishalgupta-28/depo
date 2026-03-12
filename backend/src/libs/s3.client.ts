import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Config } from "../config/config.js";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { logger } from "../utils/logger.js";

export class S3Service {
    private static instance: S3Service;
    private s3Client: S3Client;

    private constructor() {
        try {
            if (!Config.doRegion || !Config.doEndpoint || !Config.doAccessKey || !Config.doSecretKey || !Config.doBucketName) {
                throw new Error("Missing required Digital Ocean Spaces configuration values");
            }
            this.s3Client = new S3Client({
                region: "us-east-1",
                endpoint: `https://${Config.doRegion}.digitaloceanspaces.com`,
                credentials: {
                    accessKeyId: Config.doAccessKey,
                    secretAccessKey: Config.doSecretKey,
                },
                forcePathStyle: false,
            })
        } catch (error) {
            throw error;
        }

    }

    static getInstance(): S3Service {
        try {
            if (!S3Service.instance) {
                S3Service.instance = new S3Service();
            }
            logger.info('Connected to S3/Digital Ocean Spaces successfully');
            return S3Service.instance;
        } catch (error) {
            logger.error({ error }, 'Failed to create S3Service instance');
            throw error;
        }

    }

    async getUploadURL(key: string, contentType: string) {
        try {
            const cmd = new PutObjectCommand({
                Bucket: Config.doBucketName,
                Key: key,
                ContentType: contentType || "application/pdf",
                ContentDisposition: "inline"
            })
            const signedUrl = await getSignedUrl(this.s3Client, cmd, { expiresIn: 3600 });
            return signedUrl;
        } catch (error) {
            console.error(error);
            throw error;
        }
    }
    async getObject(bucket: string, key: string): Promise<Blob> {
        try {
            const cmd = new GetObjectCommand({
                Bucket: bucket,
                Key: key,
            });
            const response = await this.s3Client.send(cmd);

            if (!response.Body) {
                throw new Error('No body in S3 response');
            }

            // const chunks : Uint8Array[] = [];
            // for await (const chunk of response.Body) {
            //     chunks.push(chunk);
            // }

            // Convert the Uint8Array to a regular ArrayBuffer
            const byteArray = await response.Body.transformToByteArray();
            const arrayBuffer = new Uint8Array(byteArray).buffer;

            // Create a Blob from the ArrayBuffer
            return new Blob([arrayBuffer]);
        } catch (error) {
            console.error(error);
            throw error;
        }
    }

    async getLoadURL(key: string) {
        try {
            const cmd = new GetObjectCommand({
                Bucket: Config.doBucketName,
                Key: key,
                ResponseContentType: "application/pdf",
                ResponseContentDisposition: "inline"   // <-- ensure browser opens instead of downloads
            });

            return await getSignedUrl(this.s3Client, cmd, { expiresIn: 3600 });
        } catch (error) {
            console.error(error);
            throw error;
        }
    }
}