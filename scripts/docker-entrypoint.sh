#!/bin/sh
set -e

echo "Starting Platform Control and Revenue Management System..."

# Wait for database to be ready
echo "Waiting for database connection..."
until npx prisma db push --accept-data-loss 2>/dev/null; do
  echo "Database is unavailable - sleeping"
  sleep 2
done

echo "Database is ready!"

# Run database migrations
echo "Running database migrations..."
npx prisma migrate deploy

# Generate Prisma client (in case it's not already generated)
echo "Generating Prisma client..."
npx prisma generate

# Seed the database if needed
if [ "$NODE_ENV" = "development" ] || [ "$SEED_DATABASE" = "true" ]; then
  echo "Seeding database..."
  npx prisma db seed || echo "Seeding failed or no seed script found"
fi

# Start the application
echo "Starting the application..."
exec "$@"