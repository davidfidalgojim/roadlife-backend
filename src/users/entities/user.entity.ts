import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('users')
@Index('users_email_key', ['email'], { unique: true })
@Index('users_username_key', ['username'], { unique: true })
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 32 })
  username!: string;

  @Column({ type: 'varchar', length: 254 })
  email!: string;

  @Column({ type: 'varchar', name: 'password_hash', length: 60, select: false })
  passwordHash!: string;

  @Column({ type: 'text', name: 'avatar_url', nullable: true })
  avatarUrl!: string | null;

  @Column({ type: 'boolean', name: 'is_active', default: true })
  isActive!: boolean;

  @Column({type:'varchar', length:80, name:'display_name', nullable:true}) displayName!: string | null;
  @Column({type:'varchar', length:400, nullable:true}) bio!: string | null;
  @Column({type:'uuid', name:'avatar_key', nullable:true}) avatarKey!: string | null;
  @Column({type:'timestamptz', name:'email_verified_at', nullable:true}) emailVerifiedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
