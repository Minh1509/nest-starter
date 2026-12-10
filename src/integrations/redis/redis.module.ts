import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import IORedis, { Cluster, Redis } from 'ioredis';
import { WINSTON_MODULE_PROVIDER } from 'nest-winston';
import { Logger } from 'winston';
import { REDIS_CLIENT } from './redis.constant';
import { RedisService } from './redis.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: async (configService: ConfigService, logger: Logger) => {
        const redisUrl = new URL(configService.getOrThrow<string>('REDIS_URL'));
        const redisMode = configService.get<string>('REDIS_MODE', 'standalone');

        if (!['redis:', 'rediss:'].includes(redisUrl.protocol)) {
          throw new Error(`Unsupported Redis URL protocol: ${redisUrl.protocol}`);
        }

        if (!['standalone', 'cluster'].includes(redisMode)) {
          throw new Error(`Unsupported Redis mode: ${redisMode}`);
        }

        const database = redisUrl.pathname.replace('/', '');
        if (redisMode === 'cluster' && database && database !== '0') {
          throw new Error('Redis Cluster only supports database 0');
        }

        const nodeOptions = {
          username: redisUrl.username ? decodeURIComponent(redisUrl.username) : undefined,
          password: redisUrl.password ? decodeURIComponent(redisUrl.password) : undefined,
          ...(redisUrl.protocol === 'rediss:' ? { tls: {} } : {}),
        };

        let redisClient: Redis | Cluster;
        if (redisMode === 'cluster') {
          redisClient = new IORedis.Cluster(
            [
              {
                host: redisUrl.hostname,
                port: Number(redisUrl.port || 6379),
              },
            ],
            {
              redisOptions: nodeOptions,
              clusterRetryStrategy: (times) =>
                times < 5 ? Math.min(100 + times * 100, 1000) : null,
            },
          );
        } else {
          redisClient = new IORedis(redisUrl.toString(), {
            ...nodeOptions,
            retryStrategy: () => null,
            maxRetriesPerRequest: null,
          });
        }

        redisClient.on('error', (err) => {
          logger.error({
            message: err.message,
            stack: err.stack,
            context: 'RedisClient',
          });
        });

        if (redisClient instanceof Cluster) {
          redisClient.on('node error', (err, node) => {
            logger.error({
              message: err.message,
              stack: err.stack,
              node,
              context: 'RedisClientNode',
            });
          });
        }

        redisClient.on('ready', () => {
          logger.info({
            message: `Redis cluster client ready`,
            context: 'RedisClient',
          });
        });

        await redisClient.ping();

        return redisClient;
      },
      inject: [ConfigService, WINSTON_MODULE_PROVIDER],
    },
    RedisService,
  ],
  exports: [REDIS_CLIENT, RedisService],
})
export class RedisModule {}
