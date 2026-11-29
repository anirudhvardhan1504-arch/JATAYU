import { describe, it, expect, vi, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { SmsService } from '../services/sms.service.js';
import { getSharedUserStore } from '../auth/defaultStore.js';
import { createTokenService } from '../auth/tokens.js';
import { config } from '../config.js';

vi.mock('../auth/defaultStore.js', async () => {
  const { createPersistentUserStore } = await import('../auth/userStore.js');
  const store = createPersistentUserStore();
  return { getSharedUserStore: () => store };
});
vi.mock('../services/sms-store.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../services/sms-store.js')>();
  return { SmsStore: class extends original.SmsStore { constructor() { super(':memory:'); } } };
});
let adminToken: string;
beforeAll(async () => {
  // Exercise real authentication and routes, with isolated state and no telecom traffic.
  vi.spyOn(SmsService.prototype, 'sendRealSms').mockImplementation(async (phone) => ({
    success: true, provider: 'TELECOM_SIMULATOR', phone: phone.replace(/\s/g, ''), status: 'DELIVERED',
  }));
  const store = getSharedUserStore();
  const registered = await store.registerUser({ username: 'sms_test_admin', password: 'SmsTestPassword2026!' });
  const admin = store.assignUserRole({ targetUserId: registered.id, newRole: 'ADMIN', authorizedByRole: 'ADMIN' });
  adminToken = createTokenService({ secret: config.auth.jwtSecret }).sign({ sub: admin.id, role: 'ADMIN', rv: admin.roleVersion });
});

describe('JATAYU Cyclone Early Warning & SMS Broadcast Tests', () => {
  it('rejects anonymous requests before accessing subscriber data', async () => {
    const res = await request(app).get('/api/sms/subscribers');
    expect(res.status).toBe(401);
  });

  it('1. retrieves registered subscribers with seed coastal contacts', async () => {
    const res = await request(app).get('/api/sms/subscribers').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.subscribers.length).toBeGreaterThanOrEqual(4);

    const bapatla = res.body.subscribers.find((s: any) => s.district === 'Bapatla');
    expect(bapatla).toBeDefined();
    expect(bapatla.language).toBe('te');
  });

  it('2. adds a new citizen subscriber and prevents duplicates or missing fields', async () => {
    const res = await request(app).post('/api/sms/subscribers').set('Authorization', `Bearer ${adminToken}`).send({
      name: 'Hackathon Judge Demo',
      phone: '+91 91234 56789',
      district: 'Chennai',
      state: 'Tamil Nadu',
      language: 'en',
    });
    expect(res.status).toBe(201);
    expect(res.body.subscriber.name).toBe('Hackathon Judge Demo');
    expect(res.body.subscriber.id).toBeDefined();

    // Verify retrieval
    const listRes = await request(app).get('/api/sms/subscribers').set('Authorization', `Bearer ${adminToken}`);
    const added = listRes.body.subscribers.find((s: any) => s.phone === '+91 91234 56789');
    expect(added).toBeDefined();
  });

  it('3. triggers a 72-hour Pre-Cyclone Watch broadcast with multilingual messages', async () => {
    const res = await request(app)
      .post('/api/sms/trigger-cyclone-stage').set('Authorization', `Bearer ${adminToken}`)
      .send({
        stage: 'PRE_WATCH_72H',
        cycloneName: 'Cyclone Sagar-01',
        affectedDistricts: ['Bapatla', 'Nellore', 'Chennai'],
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.broadcast.stage).toBe('PRE_WATCH_72H');
    expect(res.body.broadcast.leadTimeHours).toBe(72);
    expect(res.body.broadcast.deliveredCount).toBeGreaterThanOrEqual(3);

    // Verify recent deliveries recorded
    const delivRes = await request(app).get('/api/sms/recent-deliveries').set('Authorization', `Bearer ${adminToken}`);
    expect(delivRes.status).toBe(200);
    expect(delivRes.body.deliveries.length).toBeGreaterThanOrEqual(1);

    const lastDeliv = delivRes.body.deliveries[0];
    expect(lastDeliv.status).toBe('DELIVERED');
    expect(lastDeliv.provider).toBe('FREE_HACKATHON_SIMULATOR');
  });

  it('4. triggers a 24-hour Cyclone Warning broadcast with evacuation orders', async () => {
    const res = await request(app)
      .post('/api/sms/trigger-cyclone-stage').set('Authorization', `Bearer ${adminToken}`)
      .send({
        stage: 'WARNING_24H',
        cycloneName: 'Cyclone Michaung-II',
        affectedDistricts: ['Chennai', 'Tiruvallur'],
      });

    expect(res.status).toBe(200);
    expect(res.body.broadcast.stage).toBe('WARNING_24H');
    expect(res.body.broadcast.severity).toBe('WARNING');
    expect(res.body.broadcast.messageTe).toContain('తీవ్ర తుఫాను');
  });

  it('5. returns correct stats and watcher controls', async () => {
    const statsRes = await request(app).get('/api/sms/stats').set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.totalSubscribers).toBeGreaterThanOrEqual(5);
    expect(statsRes.body.totalBroadcasts).toBeGreaterThanOrEqual(2);
    expect(statsRes.body.totalMessagesDelivered).toBeGreaterThanOrEqual(2);
  });

  it('6. dispatches direct SMS to a real phone number with status and delivery record', async () => {
    const directRes = await request(app)
      .post('/api/sms/send-direct').set('Authorization', `Bearer ${adminToken}`)
      .send({
        phone: '+91 98765 43210',
        recipientName: 'Officer In Charge',
        district: 'Machilipatnam',
        language: 'te',
        message: '[జటాయు-ముందస్తు హెచ్చరిక] తీరప్రాంత ప్రజలు సురక్షిత ప్రాంతాలకు తరలివెళ్లండి. హెల్ప్‌లైన్: 112',
      });

    expect(directRes.status).toBe(200);
    expect(directRes.body.success).toBe(true);
    expect(directRes.body.delivery).toBeDefined();
    expect(directRes.body.delivery.phone).toBe('+919876543210');
    expect(directRes.body.delivery.status).toBe('DELIVERED');
    expect(directRes.body.delivery.message).toContain('తీరప్రాంత ప్రజలు');

    // Reject empty phone or empty message
    const emptyRes = await request(app).post('/api/sms/send-direct').set('Authorization', `Bearer ${adminToken}`).send({ phone: '', message: '' });
    expect(emptyRes.status).toBe(400);
  });

  it('7. queries carrier gateway status and updates runtime credentials', async () => {
    const statusRes = await request(app).get('/api/sms/gateway-status').set('Authorization', `Bearer ${adminToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.activeProvider).toBeDefined();

    const configRes = await request(app)
      .post('/api/sms/gateway-config').set('Authorization', `Bearer ${adminToken}`)
      .send({
        textbeeApiKey: 'test_demo_key_12345', textbeeDeviceId: 'test-device',
      });

    expect(configRes.status).toBe(200);
    expect(configRes.body.status.hasTextBee).toBe(true);
  });
});
