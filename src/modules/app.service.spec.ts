import { AppService } from './app.service';

describe('AppService', () => {
  it('returns a valid health response', () => {
    const health = new AppService().getHealth();

    expect(health.status).toBe('ok');
    expect(health.service).toBe('nest-starter');
    expect(new Date(health.timestamp).toISOString()).toBe(health.timestamp);
  });
});
