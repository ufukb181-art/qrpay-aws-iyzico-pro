Aynı proje içinde tüm dosyaları gösterebilmem için burada tek tek açmam gerekiyor. Başlangıçta **AWS altyapısı** dosyasını (`lib/qrpay-stack.ts`) eklemiştim. Şimdi senin istediğin gibi diğer önemli dosyaları da Codex görünümüne ekleyeceğim. Bunları sırayla koyabilirim, örneğin:

---

### db/schema.sql
```sql
CREATE TABLE restaurants (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE menus (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  restaurant_id BIGINT NOT NULL,
  name VARCHAR(255) NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);

CREATE TABLE orders (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  restaurant_id BIGINT NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  status ENUM('pending','paid','cancelled') DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);

CREATE TABLE payments (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  status ENUM('initiated','succeeded','failed','refunded'),
  provider_txn_id VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

CREATE TABLE reservations (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  restaurant_id BIGINT NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  res_time DATETIME NOT NULL,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);
```

---

### src/lambdas/payOrderIyz.ts
```ts
import { APIGatewayProxyHandler } from 'aws-lambda';
import { getConnection } from './db';
import { getIyzicoClient } from './iyz';

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const { orderId } = event.pathParameters!;
    const body = JSON.parse(event.body || '{}');
    const conn = await getConnection();
    const [rows] = await conn.execute('SELECT * FROM orders WHERE id=?', [orderId]);
    if ((rows as any).length === 0) {
      return { statusCode: 404, body: 'Order not found' };
    }
    const order = (rows as any)[0];
    const iyzico = await getIyzicoClient();
    // örnek iyzico ödeme isteği
    const request = {
      locale: 'tr',
      conversationId: String(orderId),
      price: body.amount,
      paidPrice: body.amount,
      currency: 'TRY',
      installment: '1',
      basketId: String(orderId),
      paymentChannel: 'WEB',
      paymentGroup: 'PRODUCT',
      callbackUrl: `${process.env.API_URL}/webhooks/iyzico`,
      paymentCard: body.paymentCard,
      buyer: body.buyer,
      shippingAddress: body.shippingAddress,
      billingAddress: body.billingAddress,
      basketItems: body.basketItems
    };
    const result = await iyzico.payment.create(request);
    return { statusCode: 200, body: JSON.stringify(result) };
  } catch (e) {
    console.error(e);
    return { statusCode: 500, body: 'Payment failed' };
  }
};
```

---

### src/lambdas/iyz.ts
```ts
import * as AWS from 'aws-sdk';
import Iyzipay = require('iyzipay');

export async function getIyzicoClient() {
  const sm = new AWS.SecretsManager();
  const secret = await sm.getSecretValue({ SecretId: process.env.IYZ_SECRET_ARN! }).promise();
  const creds = JSON.parse(secret.SecretString!);
  return new Iyzipay({
    apiKey: creds.API_KEY,
    secretKey: creds.SECRET_KEY,
    uri: creds.BASE_URL
  });
}
```

---

Benzer şekilde tüm Lambda fonksiyonlarını (`getMenu.ts`, `splitPaymentIyz.ts`, `reservation.ts`, `cards.ts`, `adminMenu.ts`, `reports.ts`, `iyzWebhook.ts`) ve web/admin tarafındaki `index.html` dosyalarını da açabiliriz. 

➡️ İstersen sana hepsini sırayla (her dosya için ayrı blok halinde) ekleyeyim mi, yoksa önce ödeme tarafındaki tüm dosyaları (iyzico ile ilgili) tamamlama yoluna mı gidelim?



// =========================
// File: bin/app.ts
// =========================
#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { QrPayStack } from '../lib/qrpay-stack';

const app = new cdk.App();
new QrPayStack(app, 'QrPayStack', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION }
});


// =========================
// File: package.json
// =========================
{
  "name": "qrpay-aws-iyzico-pro",
  "version": "1.0.0",
  "private": true,
  "license": "MIT",
  "scripts": {
    "build": "tsc",
    "cdk": "cdk",
    "deploy": "cdk deploy --all",
    "destroy": "cdk destroy --all",
    "synth": "cdk synth"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "ts-node": "^10.9.2",
    "@types/node": "^20.11.19"
  },
  "dependencies": {
    "aws-cdk-lib": "2.151.0",
    "constructs": "^10.3.0",
    "source-map-support": "^0.5.21",
    "dotenv": "^16.4.5",
    "mysql2": "^3.9.7",
    "uuid": "^9.0.1",
    "iyzipay": "^1.1.4"
  }
}


// =========================
// File: tsconfig.json
// =========================
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "lib": ["es2020"],
    "declaration": false,
    "sourceMap": true,
    "outDir": "dist",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["bin", "lib", "src", "db"]
}


// =========================
// File: cdk.json
// =========================
{
  "app": "npx ts-node --prefer-ts-exts bin/app.ts",
  "context": {
    "@aws-cdk/core:stackRelativeExports": true
  }
}


// =========================
// File: db/schema.sql
// =========================
CREATE TABLE IF NOT EXISTS users (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  cognito_sub VARCHAR(64) UNIQUE,
  email VARCHAR(255),
  name VARCHAR(120),
  phone VARCHAR(32),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS restaurants (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  address TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tables (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  restaurant_id BIGINT NOT NULL,
  label VARCHAR(32),
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);

CREATE TABLE IF NOT EXISTS menu_items (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  restaurant_id BIGINT NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  category VARCHAR(80),
  price DECIMAL(10,2) NOT NULL,
  image_url TEXT,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);

CREATE TABLE IF NOT EXISTS reservations (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  restaurant_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  table_id BIGINT,
  reservation_time DATETIME NOT NULL,
  guest_count INT DEFAULT 1,
  status VARCHAR(32) DEFAULT 'confirmed',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS preorders (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  reservation_id BIGINT NOT NULL,
  menu_item_id BIGINT NOT NULL,
  quantity INT NOT NULL,
  notes TEXT,
  FOREIGN KEY (reservation_id) REFERENCES reservations(id),
  FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
);

CREATE TABLE IF NOT EXISTS orders (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  restaurant_id BIGINT NOT NULL,
  table_id BIGINT NOT NULL,
  status VARCHAR(32) DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
);

CREATE TABLE IF NOT EXISTS order_items (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  order_id BIGINT NOT NULL,
  menu_item_id BIGINT NOT NULL,
  quantity INT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
);

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  order_id BIGINT NOT NULL,
  user_id BIGINT,
  amount DECIMAL(10,2),
  payment_method_id BIGINT,
  status VARCHAR(32),
  transaction_id VARCHAR(128) UNIQUE,
  paid_at DATETIME,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id)
);


// =========================
// File: src/types/iyzipay.d.ts
// =========================
declare module "iyzipay" {
  interface IyzipayOptions { apiKey: string; secretKey: string; uri: string; }
  export default class Iyzipay { constructor(opts: IyzipayOptions); static LOCALE: any; static CURRENCY: any; static PAYMENT_CHANNEL: any; static PAYMENT_GROUP: any; payment: any; card: any; }
}


// =========================
// File: src/lambdas/db.ts
// =========================
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import mysql from 'mysql2/promise';

const secrets = new SecretsManagerClient({});
const DB_SECRET_ARN = process.env.DB_SECRET_ARN!;
const DB_NAME = process.env.DB_NAME!;

let pool: mysql.Pool | null = null;

async function getCredentials() {
  const res = await secrets.send(new GetSecretValueCommand({ SecretId: DB_SECRET_ARN }));
  const secret = res.SecretString ? JSON.parse(res.SecretString) : {};
  return {
    host: process.env.DB_HOST || secret.host,
    port: Number(process.env.DB_PORT || secret.port || 3306),
    user: secret.username,
    password: secret.password
  };
}

export async function getPool() {
  if (pool) return pool;
  const creds = await getCredentials();
  pool = mysql.createPool({
    host: creds.host,
    port: creds.port,
    user: creds.user,
    password: creds.password,
    database: DB_NAME,
    connectionLimit: 2
  });
  return pool;
}

export async function query(sql: string, params: any[] = []) {
  const pool = await getPool();
  const [rows] = await pool.query(sql, params);
  return rows as any[];
}


// =========================
// File: src/lambdas/iyz.ts
// =========================
// @ts-ignore
import Iyzipay from 'iyzipay';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

const secrets = new SecretsManagerClient({});
const IYZ_SECRET_ARN = process.env.IYZ_SECRET_ARN!;

export async function makeClient() {
  const res = await secrets.send(new GetSecretValueCommand({ SecretId: IYZ_SECRET_ARN }));
  const cfg = res.SecretString ? JSON.parse(res.SecretString) : {};
  const apiKey = cfg.API_KEY;
  const secretKey = cfg.SECRET_KEY;
  const uri = cfg.BASE_URL || 'https://sandbox-api.iyzipay.com';
  const client = new (Iyzipay as any)({ apiKey, secretKey, uri });
  return { client, Iyzipay: Iyzipay as any };
}


// =========================
// File: src/lambdas/getMenu.ts
// =========================
import { APIGatewayProxyEventV2 } from 'aws-lambda';
import { query } from './db';

export const handler = async (event: APIGatewayProxyEventV2) => {
  try {
    const restaurantId = event.pathParameters?.restaurantId;
    if (!restaurantId) return { statusCode: 400, body: 'restaurantId missing' };
    const rows = await query('SELECT id, name, description, price, image_url, category FROM menu_items WHERE restaurant_id = ?', [restaurantId]);
    return { statusCode: 200, body: JSON.stringify(rows), headers: {'Content-Type':'application/json'} };
  } catch (e: any) {
    console.error(e);
    return { statusCode: 500, body: 'Internal error' };
  }
};


// =========================
// File: src/lambdas/createOrder.ts
// =========================
import { APIGatewayProxyEventV2 } from 'aws-lambda';
import { getPool } from './db';

export const handler = async (event: APIGatewayProxyEventV2) => {
  try {
    const body = event.body ? JSON.parse(event.body) : {};
    const { restaurant_id, table_id, items } = body;
    if (!restaurant_id || !table_id || !Array.isArray(items) || items.length === 0) {
      return { statusCode: 400, body: 'invalid payload' };
    }
    const pool = await getPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [orderRes]: any = await conn.query(
        'INSERT INTO orders (restaurant_id, table_id, status, created_at) VALUES (?, ?, ?, NOW())',
        [restaurant_id, table_id, 'pending']
      );
      const orderId = orderRes.insertId;
      for (const it of items) {
        await conn.query(
          'INSERT INTO order_items (order_id, menu_item_id, quantity, price) VALUES (?, ?, ?, ?)',
          [orderId, it.menu_item_id, it.quantity, it.price]
        );
      }
      await conn.commit();
      return { statusCode: 201, body: JSON.stringify({ order_id: orderId }), headers: {'Content-Type':'application/json'} };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (e: any) {
    console.error(e);
    return { statusCode: 500, body: 'Internal error' };
  }
};


// =========================
// File: src/lambdas/reservation.ts
// =========================
import { APIGatewayProxyEventV2 } from 'aws-lambda';
import { getPool } from './db';

export const handler = async (event: APIGatewayProxyEventV2) => {
  try {
    const body = event.body ? JSON.parse(event.body) : {};
    const { restaurant_id, user_id, table_id, reservation_time, guest_count, preorder_items } = body;
    if (!restaurant_id || !user_id || !reservation_time) {
      return { statusCode: 400, body: 'invalid payload' };
    }
    const pool = await getPool();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [res]: any = await conn.query(
        'INSERT INTO reservations (restaurant_id, user_id, table_id, reservation_time, guest_count, status) VALUES (?, ?, ?, ?, ?, ?)',
        [restaurant_id, user_id, table_id || null, reservation_time, guest_count || 1, 'confirmed']
      );
      const reservationId = res.insertId;

      if (Array.isArray(preorder_items) && preorder_items.length > 0) {
        for (const it of preorder_items) {
          await conn.query(
            'INSERT INTO preorders (reservation_id, menu_item_id, quantity, notes) VALUES (?, ?, ?, ?)',
            [reservationId, it.menu_item_id, it.quantity, it.notes || null]
          );
        }
      }

      await conn.commit();
      return { statusCode: 201, body: JSON.stringify({ reservation_id: reservationId }), headers: {'Content-Type':'application/json'} };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (e: any) {
    console.error(e);
    return { statusCode: 500, body: 'Internal error' };
  }
};


// =========================
// File: src/lambdas/payOrderIyz.ts
// =========================
// @ts-ignore
import Iyzipay from 'iyzipay';
import { APIGatewayProxyEventV2 } from 'aws-lambda';
import { getPool } from './db';
import { makeClient } from './iyz';

export const handler = async (event: APIGatewayProxyEventV2) => {
  try {
    const orderId = event.pathParameters?.orderId;
    const body = event.body ? JSON.parse(event.body) : {};
    const { user_id, amount, currency = 'TRY', cardToken, card = null, installment = 1 } = body;
    if (!orderId || !user_id || !amount) {
      return { statusCode: 400, body: 'invalid payload' };
    }

    const { client, Iyzipay: Iyz } = await makeClient();
    const pool = await getPool();

    const [items]: any = await pool.query('SELECT oi.id, mi.name, mi.category, oi.price, oi.quantity FROM order_items oi JOIN menu_items mi ON mi.id = oi.menu_item_id WHERE oi.order_id = ?', [orderId]);
    const total = Number(amount);
    const basketItems = (items || []).map((it: any) => ({
      id: String(it.id),
      name: it.name,
      category1: it.category || 'Food',
      itemType: 'PHYSICAL',
      price: String((Number(it.price) * Number(it.quantity)).toFixed(2))
    }));

    const paymentCard = cardToken ? { cardToken } : (card || null);

    const request: any = {
      locale: Iyz.LOCALE.TR,
      conversationId: String(orderId),
      price: String(total.toFixed(2)),
      paidPrice: String(total.toFixed(2)),
      currency: Iyz.CURRENCY.TRY,
      installment: String(installment),
      basketId: String(orderId),
      paymentChannel: Iyz.PAYMENT_CHANNEL.WEB,
      paymentGroup: Iyz.PAYMENT_GROUP.PRODUCT,
      paymentCard,
      buyer: {
        id: String(user_id),
        name: 'Name',
        surname: 'Surname',
        gsmNumber: '+905551112233',
        email: 'user@example.com',
        identityNumber: '11111111111',
        lastLoginDate: new Date().toISOString(),
        registrationDate: new Date().toISOString(),
        registrationAddress: 'Address',
        ip: event.requestContext.http.sourceIp || '127.0.0.1',
        city: 'Istanbul',
        country: 'Turkey',
        zipCode: '34000'
      },
      shippingAddress: { contactName: 'Name Surname', city: 'Istanbul', country: 'Turkey', address: 'Address', zipCode: '34000' },
      billingAddress: { contactName: 'Name Surname', city: 'Istanbul', country: 'Turkey', address: 'Address', zipCode: '34000' },
      basketItems
    };

    const result = await new Promise<any>((resolve, reject) => {
      (client as any).payment.create(request, (err: any, res: any) => err ? reject(err) : resolve(res));
    });

    if (result && result.status === 'success') {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query(
          'INSERT INTO payments (order_id, user_id, amount, payment_method_id, status, transaction_id, paid_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
          [orderId, user_id, total, null, 'success', result.paymentId || result.payment_id || result.conversationId]
        );
        await conn.query('UPDATE orders SET status = ? WHERE id = ?', ['paid', orderId]);
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    }

    return { statusCode: 200, body: JSON.stringify(result), headers: {'Content-Type':'application/json'} };
  } catch (e: any) {
    console.error(e);
    const code = 500;
    return { statusCode: code, body: JSON.stringify({ error: e.message || 'Payment error' }) };
  }
};


// =========================
// File: src/lambdas/splitPaymentIyz.ts
// =========================
// @ts-ignore
import Iyzipay from 'iyzipay';
import { APIGatewayProxyEventV2 } from 'aws-lambda';
import { getPool } from './db';
import { makeClient } from './iyz';

export const handler = async (event: APIGatewayProxyEventV2) => {
  try {
    const orderId = event.pathParameters?.orderId;
    const body = event.body ? JSON.parse(event.body) : {};
    const { user_id, amount, currency = 'TRY', cardToken } = body;
    if (!orderId || !user_id || !amount || !cardToken) {
      return { statusCode: 400, body: 'invalid payload' };
    }

    const { client, Iyzipay: Iyz } = await makeClient();
    const pool = await getPool();

    const request: any = {
      locale: Iyz.LOCALE.TR,
      conversationId: String(orderId) + '-split-' + String(user_id),
      price: String(Number(amount).toFixed(2)),
      paidPrice: String(Number(amount).toFixed(2)),
      currency: Iyz.CURRENCY.TRY,
      installment: '1',
      basketId: String(orderId),
      paymentChannel: Iyz.PAYMENT_CHANNEL.WEB,
      paymentGroup: Iyz.PAYMENT_GROUP.PRODUCT,
      paymentCard: { cardToken },
      buyer: {
        id: String(user_id),
        name: 'Name',
        surname: 'Surname',
        gsmNumber: '+905551112233',
        email: 'user@example.com',
        identityNumber: '11111111111',
        registrationAddress: 'Address',
        ip: event.requestContext.http.sourceIp || '127.0.0.1',
        city: 'Istanbul',
        country: 'Turkey',
        zipCode: '34000'
      },
      shippingAddress: { contactName: 'Name Surname', city: 'Istanbul', country: 'Turkey', address: 'Address', zipCode: '34000' },
      billingAddress: { contactName: 'Name Surname', city: 'Istanbul', country: 'Turkey', address: 'Address', zipCode: '34000' },
      basketItems: [ { id: 'split', name: 'Split Payment', category1: 'Food', itemType: 'PHYSICAL', price: String(Number(amount).toFixed(2)) } ]
    };

    const result = await new Promise<any>((resolve, reject) => {
      (client as any).payment.create(request, (err: any, res: any) => err ? reject(err) : resolve(res));
    });

    if (result && result.status === 'success') {
      await pool.query(
        'INSERT INTO payments (order_id, user_id, amount, payment_method_id, status, transaction_id, paid_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
        [orderId, user_id, Number(amount), null, 'success', result.paymentId || result.conversationId]
      );
    }

    return { statusCode: 200, body: JSON.stringify(result), headers: {'Content-Type':'application/json'} };
  } catch (e: any) {
    console.error(e);
    return { statusCode: 500, body: JSON.stringify({ error: e.message || 'Payment error' }) };
  }
};


// =========================
// File: src/lambdas/cards.ts
// =========================
// @ts-ignore
import Iyzipay from 'iyzipay';
import { APIGatewayProxyEventV2 } from 'aws-lambda';
import { makeClient } from './iyz';

export const handler = async (event: APIGatewayProxyEventV2) => {
  const { client, Iyzipay: Iyz } = await makeClient();
  try {
    if (event.requestContext.http.method === 'GET') {
      const user_ref = event.queryStringParameters?.user_ref;
      if (!user_ref) return { statusCode: 400, body: 'user_ref required' };
      const req: any = { locale: Iyz.LOCALE.TR, cardUserKey: user_ref };
      const res = await new Promise<any>((resolve, reject) => (client as any).cardList.retrieve(req, (e:any, r:any)=> e?reject(e):resolve(r)));
      return { statusCode: 200, body: JSON.stringify(res), headers: {'Content-Type':'application/json'} };
    }

    if (event.requestContext.http.method === 'POST') {
      const body = event.body ? JSON.parse(event.body) : {};
      const { user_ref, cardToken, card } = body;
      if (!user_ref) return { statusCode: 400, body: 'user_ref required' };

      if (cardToken) {
        const req: any = { locale: Iyz.LOCALE.TR, cardUserKey: user_ref, cardToken };
        const res = await new Promise<any>((resolve, reject) => (client as any).card.create(req, (e:any, r:any)=> e?reject(e):resolve(r)));
        return { statusCode: 200, body: JSON.stringify(res), headers: {'Content-Type':'application/json'} };
      } else if (card) {
        const req: any = { locale: Iyz.LOCALE.TR, cardUserKey: user_ref, card };
        const res = await new Promise<any>((resolve, reject) => (client as any).card.create(req, (e:any, r:any)=> e?reject(e):resolve(r)));
        return { statusCode: 200, body: JSON.stringify(res), headers: {'Content-Type':'application/json'} };
      } else {
        return { statusCode: 400, body: 'cardToken or card required' };
      }
    }

    if (event.requestContext.http.method === 'DELETE') {
      const user_ref = event.queryStringParameters?.user_ref;
      const cardToken = event.queryStringParameters?.cardToken;
      if (!user_ref || !cardToken) return { statusCode: 400, body: 'user_ref & cardToken required' };
      const req: any = { locale: Iyz.LOCALE.TR, cardUserKey: user_ref, cardToken };
      const res = await new Promise<any>((resolve, reject) => (client as any).card.delete(req, (e:any, r:any)=> e?reject(e):resolve(r)));
      return { statusCode: 200, body: JSON.stringify(res), headers: {'Content-Type':'application/json'} };
    }

    return { statusCode: 405, body: 'method not allowed' };
  } catch (e:any) {
    console.error(e);
    return { statusCode: 500, body: JSON.stringify({ error: e.message || 'card error' }) };
  }
};


// =========================
// File: src/lambdas/iyzWebhook.ts
// =========================
import { APIGatewayProxyEventV2 } from 'aws-lambda';
import crypto from 'crypto';
import { getPool } from './db';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

const secrets = new SecretsManagerClient({});
const IYZ_SECRET_ARN = process.env.IYZ_SECRET_ARN!;

export const handler = async (event: APIGatewayProxyEventV2) => {
  try {
    const sig = event.headers['x-iyz-signature-v3'] || event.headers['X-IYZ-SIGNATURE-V3'];
    if (!sig) return { statusCode: 400, body: 'missing signature' };

    const res = await secrets.send(new GetSecretValueCommand({ SecretId: IYZ_SECRET_ARN }));
    const cfg = res.SecretString ? JSON.parse(res.SecretString) : {};
    const secretKey: string = cfg.SECRET_KEY;

    const bodyStr = event.body || '{}';
    const payload = JSON.parse(bodyStr);

    const isHpp = !!payload.token;
    let keyStr = '';
    if (!isHpp) {
      keyStr = secretKey + payload.iyziEventType + payload.paymentId + payload.paymentConversationId + payload.status;
    } else {
      keyStr = secretKey + payload.iyziEventType + payload.iyziPaymentId + payload.token + payload.paymentConversationId + payload.status;
    }
    const calc = crypto.createHmac('sha256', secretKey).update(keyStr).digest('hex');
    if (calc !== sig) {
      console.warn('invalid signature', { calc, sig });
      return { statusCode: 401, body: 'invalid signature' };
    }

    const pool = await getPool();
    const orderId = payload.paymentConversationId;
    const status = payload.status?.toLowerCase();

    if (status === 'success') {
      await pool.query('UPDATE orders SET status=? WHERE id=?', ['paid', orderId]);
      await pool.query(
        'INSERT INTO payments (order_id, user_id, amount, payment_method_id, status, transaction_id, paid_at) VALUES (?, ?, ?, ?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE status=VALUES(status)',
        [orderId, null, null, null, 'success', String(payload.paymentId || payload.iyziPaymentId)]
      );
    } else if (status === 'failure') {
      await pool.query(
        'INSERT INTO payments (order_id, user_id, amount, payment_method_id, status, transaction_id, paid_at) VALUES (?, ?, ?, ?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE status=VALUES(status)',
        [orderId, null, null, null, 'failed', String(payload.paymentId || payload.iyziPaymentId)]
      );
    }

    return { statusCode: 200, body: 'ok' };
  } catch (e:any) {
    console.error(e);
    return { statusCode: 500, body: 'internal error' };
  }
};


// =========================
// File: src/lambdas/adminMenu.ts
// =========================
import { APIGatewayProxyEventV2 } from 'aws-lambda';
import { getPool } from './db';

export const handler = async (event: APIGatewayProxyEventV2) => {
  const method = event.requestContext.http.method;
  const pool = await getPool();
  try {
    if (method === 'GET') {
      const restaurant_id = event.queryStringParameters?.restaurant_id;
      const [rows]: any = restaurant_id
        ? await pool.query('SELECT * FROM menu_items WHERE restaurant_id=?', [restaurant_id])
        : await pool.query('SELECT * FROM menu_items LIMIT 200', []);
      return { statusCode: 200, body: JSON.stringify(rows), headers: {'Content-Type':'application/json'} };
    }
    if (method === 'POST') {
      const b = event.body ? JSON.parse(event.body) : {};
      const { restaurant_id, name, price, description, category, image_url } = b;
      const [r]: any = await pool.query('INSERT INTO menu_items (restaurant_id, name, price, description, category, image_url) VALUES (?,?,?,?,?,?)',
        [restaurant_id, name, price, description, category, image_url]);
      return { statusCode: 201, body: JSON.stringify({ id: r.insertId }), headers: {'Content-Type':'application/json'} };
    }
    if (method === 'PUT') {
      const b = event.body ? JSON.parse(event.body) : {};
      const { id, name, price, description, category, image_url } = b;
      await pool.query('UPDATE menu_items SET name=?, price=?, description=?, category=?, image_url=? WHERE id=?',
        [name, price, description, category, image_url, id]);
      return { statusCode: 200, body: JSON.stringify({ ok: true }), headers: {'Content-Type':'application/json'} };
    }
    if (method === 'DELETE') {
      const id = event.queryStringParameters?.id;
      await pool.query('DELETE FROM menu_items WHERE id=?', [id]);
      return { statusCode: 200, body: JSON.stringify({ ok: true }), headers: {'Content-Type':'application/json'} };
    }
    return { statusCode: 405, body: 'method not allowed' };
  } catch (e:any) {
    console.error(e);
    return { statusCode: 500, body: JSON.stringify({ error: e.message }) };
  }
};


// =========================
// File: src/lambdas/reports.ts
// =========================
import { APIGatewayProxyEventV2 } from 'aws-lambda';
import { query } from './db';

export const handler = async (event: APIGatewayProxyEventV2) => {
  try {
    const qs = event.queryStringParameters || {};
    const from = qs.from || '2025-01-01';
    const to = qs.to || new Date().toISOString().slice(0,10);
    const rows = await query(`
      SELECT DATE(paid_at) as day, SUM(amount) as revenue, COUNT(*) as payments
      FROM payments
      WHERE status='success' AND paid_at BETWEEN ? AND DATE_ADD(?, INTERVAL 1 DAY)
      GROUP BY DATE(paid_at)
      ORDER BY day ASC
    `, [from, to]);
    return { statusCode: 200, body: JSON.stringify(rows), headers: {'Content-Type':'application/json'} };
  } catch (e:any) {
    console.error(e);
    return { statusCode: 500, body: 'internal error' };
  }
};


// =========================
// File: web/index.html
// =========================
<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>QRPay — Müşteri</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; padding: 24px; }
    header { display:flex; align-items:center; justify-content:space-between; gap:12px; }
    .container { max-width: 960px; margin: 0 auto; }
    .card { border: 1px solid #e5e7eb; border-radius: 12px; padding: 16px; margin: 12px 0; }
    .btn { padding: 10px 14px; border-radius:8px; border: none; cursor: pointer; }
    .btn-primary { background:#111827; color:white; }
    input, select, textarea { padding:10px; border:1px solid #d1d5db; border-radius:8px; width: 100%; }
    label { display:block; font-weight:600; margin-top:12px; }
    code { background:#f3f4f6; padding:2px 6px; border-radius:6px; }
    nav a { margin-right: 10px; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>QRPay</h1>
      <nav>
        <a href="#" onclick="login()">Giriş</a>
        <a href="#" onclick="logout()">Çıkış</a>
      </nav>
    </header>

    <div class="card">
      <h2>Menü Görüntüle</h2>
      <label>Restoran ID</label>
      <input id="restId" placeholder="ör. 1"/>
      <button class="btn btn-primary" onclick="loadMenu()">Menüyü Getir</button>
      <pre id="menuOut"></pre>
    </div>

    <div class="card">
      <h2>Sipariş Oluştur</h2>
      <textarea id="orderJson" rows="6" style="width:100%;">{
  "restaurant_id": 1,
  "table_id": 10,
  "items": [{"menu_item_id": 1, "quantity": 2, "price": 99.90}]
}</textarea>
      <button class="btn btn-primary" onclick="createOrder()">Sipariş Gönder</button>
      <pre id="orderOut"></pre>
    </div>

    <div class="card">
      <h2>Ödeme (iyzico)</h2>
      <p>Örnek: <code>{"user_id":1,"amount":99.90,"cardToken":"TOKEN"}</code></p>
      <input id="payOrderId" placeholder="orderId" />
      <textarea id="payJson" rows="4" style="width:100%;">{"user_id":1,"amount":99.90,"cardToken":"CARD_TOKEN"}</textarea>
      <button class="btn btn-primary" onclick="payOrder()">Öde</button>
      <pre id="payOut"></pre>
    </div>
  </div>
  <script>
    const API_BASE = 'REPLACE_WITH_API_ENDPOINT'; // cdk output
    const COGNITO_DOMAIN = 'REPLACE_WITH_COGNITO_DOMAIN'; // https://<prefix>.auth.<region>.amazoncognito.com
    const CLIENT_ID = 'REPLACE_WITH_CLIENT_ID';
    const REDIRECT_URI = window.location.origin + '/auth/callback';
    let accessToken = localStorage.getItem('access_token') || '';

    function login(){
      const url = `${COGNITO_DOMAIN}/oauth2/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=token&scope=openid+email+profile`;
      window.location.href = url;
    }
    function logout(){
      localStorage.removeItem('access_token');
      accessToken = '';
      const url = `${COGNITO_DOMAIN}/logout?client_id=${CLIENT_ID}&logout_uri=${encodeURIComponent(window.location.origin + '/auth/logout')}`;
      window.location.href = url;
    }
    function parseHash(){
      if (window.location.pathname === '/auth/callback' && window.location.hash){
        const p = new URLSearchParams(window.location.hash.slice(1));
        const tok = p.get('access_token');
        if (tok){ localStorage.setItem('access_token', tok); accessToken = tok; history.replaceState({}, '', '/'); }
      }
    }
    parseHash();

    async function loadMenu(){
      const rid = document.getElementById('restId').value;
      const res = await fetch(`${API_BASE}/menu/${rid}`);
      document.getElementById('menuOut').textContent = await res.text();
    }
    async function createOrder(){
      const body = document.getElementById('orderJson').value;
      const res = await fetch(`${API_BASE}/orders`, {
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization': 'Bearer ' + accessToken},
        body
      });
      document.getElementById('orderOut').textContent = await res.text();
    }
    async function payOrder(){
      const orderId = document.getElementById('payOrderId').value;
      const body = document.getElementById('payJson').value;
      const res = await fetch(`${API_BASE}/payments/${orderId}`, {
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization': 'Bearer ' + accessToken},
        body
      });
      document.getElementById('payOut').textContent = await res.text();
    }
  </script>
</body>
</html>


// =========================
// File: admin/index.html
// =========================
<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>QRPay Admin</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; padding: 24px; background:#fafafa; }
    .container { max-width: 1100px; margin: 0 auto; }
    header { display:flex; align-items:center; justify-content:space-between; margin-bottom:16px; }
    .card { background:white; border: 1px solid #e5e7eb; border-radius: 12px; padding: 16px; margin: 12px 0; box-shadow: 0 1px 2px rgba(0,0,0,0.02); }
    .btn { padding: 10px 14px; border-radius:8px; border: none; cursor: pointer; background:#111827; color:white; }
    input, select, textarea { padding:10px; border:1px solid #d1d5db; border-radius:8px; width: 100%; }
    table { width:100%; border-collapse: collapse; }
    th, td { padding: 8px; border-bottom:1px solid #eee; text-align:left; }
    .row { display:flex; gap:12px; }
    .grow { flex:1; }
    pre { background: #0b1021; color: #e7e7e7; padding: 10px; border-radius: 8px; overflow-x: auto; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>QRPay Admin</h1>
      <div>
        <button class="btn" onclick="login()">Giriş</button>
        <button class="btn" onclick="logout()">Çıkış</button>
      </div>
    </header>

    <div id="app"></div>
  </div>

  <script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>

  <script type="text/babel">
    const API_BASE = 'REPLACE_WITH_API_ENDPOINT';
    const COGNITO_DOMAIN = 'REPLACE_WITH_COGNITO_DOMAIN';
    const CLIENT_ID = 'REPLACE_WITH_CLIENT_ID';
    const REDIRECT_URI = window.location.origin + '/auth/callback';
    let accessToken = localStorage.getItem('access_token') || '';

    function login(){
      const url = `${COGNITO_DOMAIN}/oauth2/authorize?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=token&scope=openid+email+profile`;
      window.location.href = url;
    }
    function logout(){
      localStorage.removeItem('access_token');
      accessToken = '';
      const url = `${COGNITO_DOMAIN}/logout?client_id=${CLIENT_ID}&logout_uri=${encodeURIComponent(window.location.origin + '/auth/logout')}`;
      window.location.href = url;
    }
    (function parseHash(){
      if (window.location.pathname === '/auth/callback' && window.location.hash){
        const p = new URLSearchParams(window.location.hash.slice(1));
        const tok = p.get('access_token');
        if (tok){ localStorage.setItem('access_token', tok); accessToken = tok; history.replaceState({}, '', '/'); }
      }
    })();

    const fetchJSON = async (url, opts={}) => {
      const res = await fetch(url, {
        ...opts,
        headers: { 'Content-Type':'application/json','Authorization': 'Bearer ' + accessToken, ...(opts.headers||{}) }
      });
      const txt = await res.text();
      try { return JSON.parse(txt); } catch { return txt; }
    };

    function MenuManager(){
      const [restaurantId, setRestaurantId] = React.useState('1');
      const [items, setItems] = React.useState([]);
      const [form, setForm] = React.useState({ name:'', price:'', description:'', category:'', image_url:'' });

      const load = async () => {
        const data = await fetchJSON(`${API_BASE}/admin/menu?restaurant_id=${restaurantId}`);
        setItems(Array.isArray(data) ? data : []);
      };

      React.useEffect(() => { load(); }, []);

      const create = async () => {
        const payload = { ...form, restaurant_id: Number(restaurantId), price: Number(form.price) };
        const res = await fetchJSON(`${API_BASE}/admin/menu`, { method:'POST', body: JSON.stringify(payload) });
        await load();
      };
      const update = async (it) => {
        const res = await fetchJSON(`${API_BASE}/admin/menu`, { method:'PUT', body: JSON.stringify(it) });
        await load();
      };
      const del = async (id) => {
        const res = await fetchJSON(`${API_BASE}/admin/menu?id=${id}`, { method:'DELETE' });
        await load();
      };

      return (
        <div className="card">
          <h2>Menü Yönetimi</h2>
          <div className="row">
            <div className="grow">
              <label>Restoran ID</label>
              <input value={restaurantId} onChange={e=>setRestaurantId(e.target.value)} />
            </div>
            <div><button className="btn" onClick={load}>Yenile</button></div>
          </div>
          <table>
            <thead><tr><th>ID</th><th>Ad</th><th>Fiyat</th><th>Kategori</th><th>İşlem</th></tr></thead>
            <tbody>
              {items.map(it => (
                <tr key={it.id}>
                  <td>{it.id}</td>
                  <td><input value={it.name} onChange={e=>it.name=e.target.value} /></td>
                  <td><input value={it.price} onChange={e=>it.price=e.target.value} /></td>
                  <td><input value={it.category||''} onChange={e=>it.category=e.target.value} /></td>
                  <td>
                    <button className="btn" onClick={()=>update(it)}>Kaydet</button>
                    <button className="btn" style={{marginLeft:8, background:'#991b1b'}} onClick={()=>del(it.id)}>Sil</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Yeni Kalem</h3>
          <div className="row">
            <input className="grow" placeholder="Ad" value={form.name} onChange={e=>setForm({...form, name:e.target.value})}/>
            <input className="grow" placeholder="Fiyat" value={form.price} onChange={e=>setForm({...form, price:e.target.value})}/>
            <input className="grow" placeholder="Kategori" value={form.category} onChange={e=>setForm({...form, category:e.target.value})}/>
          </div>
          <label>Açıklama</label>
          <textarea rows="3" value={form.description} onChange={e=>setForm({...form, description:e.target.value})}></textarea>
          <label>Görsel URL</label>
          <input value={form.image_url} onChange={e=>setForm({...form, image_url:e.target.value})} />
          <button className="btn" onClick={create}>Ekle</button>
        </div>
      );
    }

    function Reports(){
      const [rows, setRows] = React.useState([]);
      const [from, setFrom] = React.useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0,10));
      const [to, setTo] = React.useState(new Date().toISOString().slice(0,10));
      const canvasRef = React.useRef(null);

      const load = async () => {
        const data = await fetchJSON(`${API_BASE}/admin/reports/sales?from=${from}&to=${to}`);
        setRows(Array.isArray(data) ? data : []);
        setTimeout(draw, 50);
      };

      const draw = () => {
        const ctx = canvasRef.current.getContext('2d');
        const labels = rows.map(r=>r.day);
        const values = rows.map(r=>r.revenue);
        if (window.myChart) window.myChart.destroy();
        window.myChart = new Chart(ctx, {
          type: 'bar',
          data: { labels, datasets: [{ label: 'Günlük Gelir (TL)', data: values }] },
          options: { responsive: true, scales: { y: { beginAtZero: true } } }
        });
      };

      React.useEffect(() => { load(); }, []);

      return (
        <div className="card">
          <h2>Raporlar</h2>
          <div className="row">
            <div className="grow">
              <label>Başlangıç</label>
              <input type="date" value={from} onChange={e=>setFrom(e.target.value)} />
            </div>
            <div className="grow">
              <label>Bitiş</label>
              <input type="date" value={to} onChange={e=>setTo(e.target.value)} />
            </div>
            <div><button className="btn" onClick={load}>Getir</button></div>
          </div>
          <canvas ref={canvasRef} height="120"></canvas>
          <pre>{JSON.stringify(rows, null, 2)}</pre>
        </div>
      );
    }

    function AppRoot(){
      return (<>
        <MenuManager />
        <Reports />
      </>);
    }

    const root = ReactDOM.createRoot(document.getElementById('app'));
    root.render(<AppRoot />);
  </script>
</body>
</html>


// =========================
// File: README.md (kısa)
// =========================
# QRPay — Tam Sürüm (iyzico) · AWS Serverless

- CDK altyapısı (VPC, Aurora MySQL v2, API Gateway HTTP API + Lambda, S3+CloudFront, Cognito Hosted UI, Secrets Manager)
- Lambda API'leri: menü, sipariş, ödeme (iyzico), kart yönetimi, rezervasyon, admin CRUD, raporlar
- Web (müşteri) ve Admin (React + Chart.js) arayüzleri

Kurulum:
```
npm install
npm run build
cdk bootstrap
npm run deploy
```
Çıktılardan `ApiUrl`, `SiteUrl`, `AdminUrl`, `CognitoDomain`, `UserPoolClientId` değerlerini web/admin'e yerleştirin. Secrets Manager'da `IyzicoSecret` anahtarlarını girin.
