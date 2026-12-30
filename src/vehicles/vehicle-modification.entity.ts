import { Column, Entity, Index, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('vehicle_modifications')
@Index(['vehicleId'])
export class VehicleModification {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({type:'uuid', name:'vehicle_id'}) vehicleId!: string;
  @Column({type:'varchar', name:'name', nullable:false, length:100}) name!: string;
  @Column({type:'varchar', name:'category', nullable:false, length:32}) category!: string;
  @Column({type:'varchar', name:'manufacturer', nullable:true, length:100}) manufacturer!: string | null;
  @Column({type:'varchar', name:'product_model', nullable:true, length:100}) productModel!: string | null;
  @Column({type:'varchar', name:'description', nullable:true, length:2000}) description!: string | null;
  @Column({type:'date', name:'installed_at', nullable:true}) installedAt!: string | null;
  @Column({type:'integer', name:'mileage_at_installation_km', nullable:true}) mileageAtInstallationKm!: number | null;
  @Column({type:'numeric', name:'cost', nullable:true, precision: 10, scale: 2}) cost!: number | string | null;
  @Column({type:'varchar', name:'currency', nullable:true, length:3}) currency!: string | null;
  @CreateDateColumn({type:'timestamptz', name:'created_at'}) createdAt!: Date;
  @UpdateDateColumn({type:'timestamptz', name:'updated_at'}) updatedAt!: Date;
}
