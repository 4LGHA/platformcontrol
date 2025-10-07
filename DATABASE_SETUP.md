# PostgreSQL Database Setup Guide
## Platform Control & Revenue Management System

This guide provides multiple options for setting up PostgreSQL for local development.

---

## 🚀 **Quick Start Options**

### **Option 1: Manual PostgreSQL Installation (Recommended for Local Development)**

#### **Step 1: Download PostgreSQL**
1. **Download PostgreSQL**: Visit https://www.postgresql.org/download/windows/
2. **Choose Version**: Download PostgreSQL 15 or 16 (latest stable)
3. **Run Installer**: Execute the downloaded `.exe` file as Administrator

#### **Step 2: Installation Configuration**
During installation, configure the following:
- **Installation Directory**: `C:\Program Files\PostgreSQL\16` (default)
- **Data Directory**: `C:\Program Files\PostgreSQL\16\data` (default)
- **Port**: `5432` (default)
- **Superuser Password**: Set a strong password (remember this!)
- **Locale**: Default locale (English, United States)

#### **Step 3: Post-Installation Setup**
1. **Add to PATH**: The installer should add PostgreSQL to your system PATH
2. **Verify Installation**: Open new Command Prompt/PowerShell and run:
   ```bash
   psql --version
   ```
3. **Create Database**: 
   ```bash
   createdb -U postgres platform_db
   ```

#### **Step 4: Update Environment Variables**
Update your `.env.local` file:
```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/platform_db"
DIRECT_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/platform_db"
```

---

### **Option 2: Docker PostgreSQL (If Docker is Available)**

#### **Step 1: Install Docker Desktop**
1. Download from https://www.docker.com/products/docker-desktop/
2. Install and restart your computer
3. Start Docker Desktop

#### **Step 2: Run PostgreSQL Container**
```bash
docker run --name postgres-platform \
  -e POSTGRES_PASSWORD=postgres123 \
  -e POSTGRES_DB=platform_db \
  -p 5432:5432 \
  -d postgres:15
```

#### **Step 3: Update Environment Variables**
```env
DATABASE_URL="postgresql://postgres:postgres123@localhost:5432/platform_db"
DIRECT_URL="postgresql://postgres:postgres123@localhost:5432/platform_db"
```

---

### **Option 3: Cloud PostgreSQL (Instant Setup)**

#### **Supabase (Recommended)**
1. Visit https://supabase.com/
2. Create free account
3. Create new project
4. Copy connection string from Settings > Database
5. Update `.env.local` with provided connection string

#### **Railway**
1. Visit https://railway.app/
2. Create account and new project
3. Add PostgreSQL service
4. Copy connection string
5. Update `.env.local`

#### **Neon**
1. Visit https://neon.tech/
2. Create free account
3. Create database
4. Copy connection string
5. Update `.env.local`

---

### **Option 4: Temporary SQLite (Development Only)**

If you need to continue development immediately, you can temporarily use SQLite:

#### **Step 1: Update Environment**
```env
DATABASE_URL="file:./prisma/dev.db"
```

#### **Step 2: Update Prisma Schema**
Change the provider in `prisma/schema.prisma`:
```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}
```

**Note**: You'll need to convert JSON fields back to String for SQLite compatibility.

---

## 🔧 **Next Steps After Database Setup**

### **1. Run Database Migrations**
```bash
npx prisma migrate dev --name init
```

### **2. Generate Prisma Client**
```bash
npx prisma generate
```

### **3. Seed Database (Optional)**
```bash
npx prisma db seed
```

### **4. Verify Setup**
```bash
npx prisma studio
```

---

## 🐛 **Troubleshooting**

### **Common Issues**

#### **PostgreSQL Service Not Starting**
- Check Windows Services (`services.msc`)
- Look for "postgresql-x64-16" service
- Start the service manually if stopped

#### **Connection Refused**
- Verify PostgreSQL is running on port 5432
- Check firewall settings
- Ensure correct password in connection string

#### **Permission Denied**
- Run Command Prompt/PowerShell as Administrator
- Check PostgreSQL user permissions
- Verify database exists

#### **Port Already in Use**
- Check if another service is using port 5432
- Use different port in PostgreSQL configuration
- Update connection string accordingly

### **Verification Commands**
```bash
# Check if PostgreSQL is running
netstat -an | findstr :5432

# Test connection
psql -U postgres -h localhost -p 5432 -d platform_db

# List databases
psql -U postgres -l
```

---

## 📋 **Environment Variables Template**

Create/update your `.env.local` file:

```env
# Database Configuration
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/platform_db"
DIRECT_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/platform_db"

# Authentication
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="your-secret-key-here"

# Other configurations...
```

---

## ✅ **Verification Checklist**

- [ ] PostgreSQL installed and running
- [ ] Database `platform_db` created
- [ ] Connection string updated in `.env.local`
- [ ] Can connect using `psql` command
- [ ] Prisma can connect to database
- [ ] Ready to run migrations

---

## 🚀 **Ready to Continue?**

Once your database is set up, you can proceed with:
1. Running database migrations
2. Seeding test data
3. Moving to Phase 2 (Authentication & Authorization)

Choose the option that works best for your environment and let's continue building your platform!