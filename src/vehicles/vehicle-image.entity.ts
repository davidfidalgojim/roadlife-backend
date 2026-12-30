import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('vehicle_images')
@Index(['vehicleId'])
export class VehicleImage {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({type:'uuid', name:'vehicle_id'}) vehicleId!: string;
  @Column({type:'uuid', name:'storage_key', select:false}) storageKey!: string;
  @Column({type:'varchar', length:32, name:'mime_type'}) mimeType!: string;
  @Column({type:'integer'}) size!: number;
  @Column({type:'integer', name:'sort_order'}) sortOrder!: number;
  @Column({type:'boolean', name:'is_primary'}) isPrimary!: boolean;
  @CreateDateColumn({type:'timestamptz', name:'created_at'}) createdAt!: Date;
}
